import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieSession from 'cookie-session';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { z } from 'zod';
import type { AppEnv } from './env.js';
import type { AuthStore } from './auth.js';
import type { StatusHistory } from './history.js';
import type { AlertLog } from './alertLog.js';
import type { TagHistory } from './tagHistory.js';
import type { SessionStore } from './sessions.js';
import { alertSettingsFrom, parseWebhookHeaders, sendWebhook } from './webhook.js';
import {
  getDashboardIcon,
  getIconifyIcon,
  isSupportedIconLibrary,
  isValidDashboardIcon,
  isValidIconifyIcon,
  searchIcons,
  type IconSearchItem,
} from './icons.js';
import { LocalIconStore, localIconFileName } from './localIcons.js';
import { checkFrameEmbedding, normalizeFrameOrigin } from './frameCheck.js';
import type { ConfigStore } from './store.js';
import { resolveTagUrl, type StatusService } from './status.js';
import {
  backgroundUpdateSchema,
  alertUpdateSchema,
  backupBundleSchema,
  backupRestoreSchema,
  batchTagActionSchema,
  brandingUpdateSchema,
  changePasswordSchema,
  groupInputSchema,
  groupReorderSchema,
  lineModeUpdateSchema,
  loginSchema,
  reorderSchema,
  isHttpUrl,
  tagInputSchema,
} from './schemas.js';
import type { AuthResponse, BootstrapResponse, BrandingResponse } from './types.js';

type Handler = (req: Request, res: Response, next: NextFunction) => unknown;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FRAME_CHECK_CACHE_TTL_MS = 5 * 60 * 1000;
const FRAME_CHECK_CACHE_MAX = 200;

interface AppDependencies {
  env: AppEnv;
  store: ConfigStore;
  status: StatusService;
  auth: AuthStore;
  history: StatusHistory;
  alertLog: AlertLog;
  tagHistory: TagHistory;
  sessions: SessionStore;
}

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

function route(handler: Handler): Handler {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left).digest();
  const rightHash = createHash('sha256').update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, label = '请求参数'): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const pathLabel = issue?.path.length ? `${issue.path.join('.')}：` : '';
    throw new HttpError(400, `${label}无效：${pathLabel}${issue?.message ?? '格式错误'}`);
  }
  return result.data;
}

function parseTagOrThrow(value: unknown): ReturnType<typeof tagInputSchema.parse> {
  const input = parseOrThrow(tagInputSchema, value);
  if (input.statusMode === 'onepanel' && input.containers.length === 0) {
    throw new HttpError(400, '输入无效：使用 1Panel 容器状态时至少选择一个容器');
  }
  return input;
}

function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  try {
    const url = new URL(value, 'http://panel.local');
    if (url.origin !== 'http://panel.local' || !url.pathname.startsWith('/')) {
      return null;
    }
    if (url.pathname.startsWith('/login')) {
      return null;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function newCsrfToken(): string {
  return randomBytes(24).toString('base64url');
}

function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return typeof value === 'string' ? value : '';
}

function effectiveBranding(env: AppEnv, store: ConfigStore): BrandingResponse {
  const settings = store.getSettings();
  return {
    panelTitle: settings.panelTitle || env.panelTitle,
    logoUrl: settings.logoUrl || '/logo.png',
  };
}

export function createApp(deps: AppDependencies): express.Express {
  const { env, store, status, auth, history, alertLog, tagHistory, sessions } = deps;
  const localIcons = new LocalIconStore(path.join(env.dataDir, 'icons'));
  const frameCheckCache = new Map<
    string,
    { result: { blocked: boolean; reason: string }; expiresAt: number }
  >();
  const referencedLocalIcons = (extraUrls: string[] = []): Set<string> => {
    const settings = store.getSettings();
    const urls = [
      settings.logoUrl,
      settings.backgroundUrl,
      ...store.getTabs().map((tag) => tag.iconUrl),
      ...extraUrls,
    ];
    const files = new Set<string>();
    for (const url of urls) {
      const fileName = localIconFileName(url);
      if (fileName) {
        files.add(fileName);
      }
    }
    return files;
  };
  const removeLocalIconIfUnused = (iconUrl: string): void => {
    const fileName = localIconFileName(iconUrl);
    if (!fileName || referencedLocalIcons().has(fileName)) {
      return;
    }
    localIcons.remove(fileName);
  };
  const app = express();
  const webDistDir = env.webDistDir;
  const indexFile = path.join(webDistDir, 'index.html');
  const sessionKey = createHash('sha256')
    .update(env.sessionSecret)
    .update('\0')
    .update(env.password)
    .digest('hex');

  const isAuthenticated = (req: Request): boolean => {
    const session = req.session;
    if (!session?.user || session.user !== env.username) {
      return false;
    }
    const issuedAt = session.issuedAt;
    if (typeof issuedAt !== 'number' || !Number.isFinite(issuedAt)) {
      return false;
    }
    const age = Date.now() - issuedAt;
    const sessionId = session.sessionId;
    if (typeof sessionId !== 'string' || !sessions.has(sessionId, auth.sessionVersion)) {
      return false;
    }
    sessions.touch(sessionId);
    return (
      age >= 0 &&
      age < SESSION_TTL_MS &&
      session.authVersion === auth.sessionVersion
    );
  };

  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy:
        env.nodeEnv === 'production'
          ? {
              useDefaults: false,
              directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:', 'http:', 'https:'],
                connectSrc: ["'self'"],
                fontSrc: ["'self'", 'data:'],
                frameSrc: ['http:', 'https:'],
                manifestSrc: ["'self'"],
                workerSrc: ["'self'"],
                formAction: ["'self'"],
                frameAncestors: ["'self'"],
                objectSrc: ["'none'"],
              },
            }
          : false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  app.use(
    cookieSession({
      name: 'tabquay.sid',
      keys: [sessionKey],
      maxAge: 7 * 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
    }),
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  // Only mark the cookie Secure when the externally visible protocol is HTTPS.
  app.use((req, _res, next) => {
    req.sessionOptions.secure = req.protocol === 'https';
    next();
  });

  const jsonBody = express.json({ limit: '256kb', strict: true });
  const restoreJsonBody = express.json({ limit: '32mb', strict: true });
  app.use((req, res, next) => {
    if (req.method === 'POST' && req.path === '/api/admin/backup/restore') {
      next();
      return;
    }
    jsonBody(req, res, next);
  });

  app.use('/assets', express.static(path.join(webDistDir, 'assets'), {
    maxAge: '1y',
    immutable: true,
    fallthrough: true,
  }));
  app.use('/assets', (_req, res) => {
    res.status(404).end();
  });
  app.get('/theme-init.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(webDistDir, 'theme-init.js'), (error) => {
      if (error) {
        res.status(204).end();
      }
    });
  });
  for (const fileName of ['sw.js', 'manifest.webmanifest', 'icon-192.png']) {
    app.get(`/${fileName}`, (_req, res) => {
      res.setHeader('Cache-Control', fileName === 'sw.js' ? 'no-cache' : 'public, max-age=3600');
      res.sendFile(path.join(webDistDir, fileName), (error) => {
        if (error) {
          res.status(404).end();
        }
      });
    });
  }
  app.get('/logo.png', (_req, res) => {
    res.sendFile(path.join(webDistDir, 'logo.png'), (error) => {
      if (error) {
        res.status(204).end();
      }
    });
  });
  app.get('/favicon.png', (_req, res) => {
    res.sendFile(path.join(webDistDir, 'favicon.png'), (error) => {
      if (error) {
        res.status(204).end();
      }
    });
  });
  app.get('/logo.svg', (_req, res) => {
    res.redirect(302, '/logo.png');
  });
  app.get('/favicon.svg', (_req, res) => {
    res.redirect(302, '/favicon.png');
  });
  app.get('/favicon.ico', (_req, res) => {
    res.redirect(302, '/favicon.png');
  });

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', uptime: Math.floor(process.uptime()) });
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get(
    '/api/public/background',
    route((_req, res) => {
      res.json({ backgroundUrl: store.getSettings().backgroundUrl });
    }),
  );

  app.get(
    '/api/public/branding',
    route((_req, res) => {
      res.json(effectiveBranding(env, store));
    }),
  );

  app.get(
    '/api/public/icons/iconify/:prefix/:file',
    route(async (req, res) => {
      const prefix = routeParam(req, 'prefix');
      const file = routeParam(req, 'file');
      if (!file.endsWith('.svg')) {
        res.status(404).end();
        return;
      }
      const name = file.slice(0, -4);
      if (!isValidIconifyIcon(prefix, name)) {
        res.status(404).end();
        return;
      }
      try {
        const icon = await getIconifyIcon(prefix, name);
        res.setHeader('Content-Type', icon.contentType);
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        res.send(icon.body);
      } catch {
        res.status(502).end();
      }
    }),
  );

  app.get(
    '/api/public/icons/dashboard/:format/:file',
    route(async (req, res) => {
      const format = routeParam(req, 'format');
      const file = routeParam(req, 'file');
      const extension = `.${format}`;
      const slug = file.endsWith(extension) ? file.slice(0, -extension.length) : '';
      if (!isValidDashboardIcon(format, slug)) {
        res.status(404).end();
        return;
      }
      try {
        const icon = await getDashboardIcon(format, slug);
        res.setHeader('Content-Type', icon.contentType);
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        res.send(icon.body);
      } catch {
        res.status(502).end();
      }
    }),
  );

  app.get(
    '/api/public/icons/local/:file',
    route((req, res) => {
      const icon = localIcons.read(routeParam(req, 'file'));
      if (!icon) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', icon.contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      );
      res.send(icon.body);
    }),
  );

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_req, res) => {
      res.status(429).json({ error: '登录尝试过于频繁，请稍后再试' });
    },
  });

  app.post(
    '/api/auth/login',
    loginLimiter,
    route((req, res) => {
      const credentials = parseOrThrow(loginSchema, req.body, '登录信息');
      const usernameOk = constantTimeEqual(credentials.username, env.username);
      const passwordOk = auth.verifyPassword(credentials.password);

      if (!usernameOk || !passwordOk) {
        res.status(401).json({ error: '用户名或密码错误' });
        return;
      }

      if (!req.session) {
        throw new HttpError(500, '会话初始化失败');
      }
      req.session.user = env.username;
      req.session.csrfToken = newCsrfToken();
      req.session.issuedAt = Date.now();
      req.session.authVersion = auth.sessionVersion;
      req.session.sessionId = sessions.create({
        userAgent: req.get('user-agent') ?? '',
        ip: req.ip ?? '',
        authVersion: auth.sessionVersion,
      });

      const response: AuthResponse = {
        user: env.username,
        csrfToken: req.session.csrfToken as string,
      };
      res.json(response);
    }),
  );

  const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
    if (!isAuthenticated(req)) {
      if (req.session?.user) {
        req.session = null;
      }
      res.status(401).json({ error: '未登录' });
      return;
    }
    next();
  };

  const requireCsrf = (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const expected = req.session?.csrfToken;
    const supplied = req.get('x-csrf-token');
    if (
      typeof expected !== 'string' ||
      typeof supplied !== 'string' ||
      !constantTimeEqual(expected, supplied)
    ) {
      res.status(403).json({ error: '请求校验失败，请刷新页面后重试' });
      return;
    }
    next();
  };

  app.use('/api', requireAuth);
  app.use('/api', requireCsrf);

  app.get(
    '/api/auth/me',
    route((req, res) => {
      const response: AuthResponse = {
        user: req.session?.user as string,
        csrfToken: req.session?.csrfToken as string,
      };
      res.json(response);
    }),
  );

  app.post(
    '/api/auth/logout',
    route((req, res) => {
      const sessionId = req.session?.sessionId;
      if (typeof sessionId === 'string') {
        sessions.remove(sessionId);
      }
      req.session = null;
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/auth/password',
    route((req, res) => {
      const input = parseOrThrow(changePasswordSchema, req.body, '密码设置');
      if (!auth.verifyPassword(input.currentPassword)) {
        throw new HttpError(400, '当前密码不正确');
      }
      if (input.newPassword === input.currentPassword) {
        throw new HttpError(400, '新密码不能与当前密码相同');
      }
      const sessionVersion = auth.setPassword(input.newPassword);
      if (req.session) {
        req.session.authVersion = sessionVersion;
        const sessionId = req.session.sessionId;
        if (typeof sessionId === 'string') {
          sessions.removeOthers(sessionId);
          sessions.setAuthVersion(sessionId, sessionVersion);
        }
        req.session.csrfToken = newCsrfToken();
      }
      res.json({
        ok: true,
        user: env.username,
        csrfToken: req.session?.csrfToken as string,
      });
    }),
  );

  app.post(
    '/api/auth/logout-all',
    route((req, res) => {
      auth.invalidateSessions();
      sessions.clear();
      req.session = null;
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/auth/sessions',
    route((req, res) => {
      const currentId = req.session?.sessionId;
      const list = sessions
        .list()
        .filter((record) => record.authVersion === auth.sessionVersion)
        .map((record) => ({
          id: record.id,
          createdAt: record.createdAt,
          lastSeenAt: record.lastSeenAt,
          userAgent: record.userAgent,
          ip: record.ip,
          current: record.id === currentId,
        }));
      res.json({ sessions: list });
    }),
  );

  app.delete(
    '/api/auth/sessions/:id',
    route((req, res) => {
      const id = routeParam(req, 'id');
      if (id === req.session?.sessionId) {
        throw new HttpError(400, '当前会话请使用退出登录');
      }
      if (!sessions.remove(id)) {
        throw new HttpError(404, '会话不存在');
      }
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/bootstrap',
    route((req, res) => {
      const branding = effectiveBranding(env, store);
      const response: BootstrapResponse = {
        user: req.session?.user as string,
        csrfToken: req.session?.csrfToken as string,
        panelTitle: branding.panelTitle,
        logoUrl: branding.logoUrl,
        settings: store.getSettings(),
        groups: store.getGroups(),
        tabs: store.getTabs(),
      };
      res.json(response);
    }),
  );

  app.get(
    '/api/tags/:id/frame-check',
    route(async (req, res) => {
      const tag = store.getTag(routeParam(req, 'id'));
      if (!tag) {
        throw new HttpError(404, '标签不存在');
      }
      const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
      const appOrigin = rawOrigin
        ? normalizeFrameOrigin(rawOrigin)
        : normalizeFrameOrigin(`${req.protocol}://${req.get('host') ?? 'localhost'}`);
      if (!appOrigin) {
        throw new HttpError(400, '无效的面板地址');
      }
      const url = resolveTagUrl(tag, store.getSettings().lineMode);
      const refresh = req.query.refresh === '1';
      const cacheKey = `${url}|${appOrigin}`;
      const cached = frameCheckCache.get(cacheKey);
      let result = cached && cached.expiresAt > Date.now() ? cached.result : null;
      if (!refresh && result) {
        res.json({ tagId: tag.id, url, ...result });
        return;
      }
      result = await checkFrameEmbedding(url, appOrigin);
      if (frameCheckCache.size >= FRAME_CHECK_CACHE_MAX) {
        const oldest = frameCheckCache.keys().next().value;
        if (oldest) {
          frameCheckCache.delete(oldest);
        }
      }
      frameCheckCache.set(cacheKey, {
        result,
        expiresAt: Date.now() + FRAME_CHECK_CACHE_TTL_MS,
      });
      res.json({ tagId: tag.id, url, ...result });
    }),
  );

  app.get(
    '/api/status',
    route((_req, res) => {
      res.json(status.getStatus());
    }),
  );

  app.get(
    '/api/status/history',
    route((_req, res) => {
      res.json({
        samples: history.getSamples(),
        generatedAt: new Date().toISOString(),
        retentionHours: 24,
        intervalSeconds: 60,
      });
    }),
  );

  app.get(
    '/api/icons/search',
    route(async (req, res) => {
      const query = typeof req.query.query === 'string' ? req.query.query.trim() : '';
      if (query.length > 80) {
        throw new HttpError(400, '搜索关键词不能超过 80 个字符');
      }
      const library = typeof req.query.library === 'string' ? req.query.library : 'all';
      if (library !== 'local' && !isSupportedIconLibrary(library)) {
        throw new HttpError(400, '不支持的图标库');
      }
      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 72;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 96) : 72;
      if (library === 'local') {
        res.json(localIcons.search(query, limit));
        return;
      }
      if (!query) {
        res.json({ icons: [], total: 0 });
        return;
      }
      try {
        const online = await searchIcons(query, library, limit);
        if (library !== 'all') {
          res.json(online);
          return;
        }
        const local = localIcons.search(query, limit);
        if (!local.icons.length) {
          res.json(online);
          return;
        }
        const merged: IconSearchItem[] = [];
        for (let index = 0; index < Math.max(local.icons.length, online.icons.length); index += 1) {
          if (local.icons[index]) {
            merged.push(local.icons[index]!);
          }
          if (online.icons[index]) {
            merged.push(online.icons[index]!);
          }
          if (merged.length >= limit) {
            break;
          }
        }
        res.json({ icons: merged.slice(0, limit), total: local.total + online.total });
      } catch (error) {
        throw new HttpError(502, error instanceof Error ? error.message : '无法获取在线图标');
      }
    }),
  );

  app.post(
    '/api/admin/icons/upload',
    express.raw({ type: () => true, limit: '2mb' }),
    route(async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new HttpError(400, '请选择要上传的图标文件');
      }
      const filename = typeof req.query.filename === 'string' ? req.query.filename : 'icon';
      try {
        const icon = localIcons.save(req.body, filename);
        res.status(201).json(icon);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '保存图标失败');
      }
    }),
  );

  app.post(
    '/api/admin/icons/fetch',
    route(async (req, res) => {
      const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!isHttpUrl(url)) {
        throw new HttpError(400, '请输入有效的 http:// 或 https:// 标签地址');
      }
      try {
        res.json(await localIcons.fetchCandidates(url));
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '获取标签图标失败');
      }
    }),
  );

  app.get(
    '/api/admin/icons/candidates/:token/:index',
    route((req, res) => {
      const index = Number(routeParam(req, 'index'));
      const candidate = localIcons.getCandidate(routeParam(req, 'token'), index);
      if (!candidate) {
        throw new HttpError(404, '候选图标已过期，请重新获取');
      }
      res.setHeader('Content-Type', candidate.contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      );
      res.send(candidate.body);
    }),
  );

  app.post(
    '/api/admin/icons/candidates/:token/:index',
    route((req, res) => {
      const index = Number(routeParam(req, 'index'));
      try {
        const icon = localIcons.saveCandidate(routeParam(req, 'token'), index);
        res.status(201).json(icon);
      } catch (error) {
        throw new HttpError(404, error instanceof Error ? error.message : '候选图标已过期');
      }
    }),
  );

  app.delete(
    '/api/admin/icons/candidates/:token',
    route((req, res) => {
      localIcons.discardCandidates(routeParam(req, 'token'));
      res.status(204).end();
    }),
  );

  app.post(
    '/api/admin/icons/cleanup',
    route((req, res) => {
      const protect = Array.isArray(req.body?.protect)
        ? req.body.protect.filter((value: unknown): value is string => typeof value === 'string').slice(0, 100)
        : [];
      const removed = localIcons.removeUnreferenced(referencedLocalIcons(protect));
      res.json({ removed });
    }),
  );

  app.get(
    '/api/admin/backup',
    route((_req, res) => {
      const icons: Record<string, string> = {};
      for (const fileName of localIcons.list()) {
        const icon = localIcons.read(fileName);
        if (icon) {
          icons[fileName] = icon.body.toString('base64');
        }
      }
      res.json({
        format: 'tabquay-backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: store.getData(),
        icons,
      });
    }),
  );

  app.post(
    '/api/admin/backup/restore',
    restoreJsonBody,
    route((req, res) => {
      const request = parseOrThrow(backupRestoreSchema, req.body, '备份文件');
      const bundle = request.bundle;
      const groupIds = new Set(bundle.data.groups.map((group) => group.id));
      for (const tag of bundle.data.tabs) {
        if (tag.groupId && !groupIds.has(tag.groupId)) {
          throw new HttpError(400, `备份文件无效：标签 ${tag.name} 引用了不存在的分组`);
        }
      }
      const decodedIcons: Array<[string, Buffer]> = [];
      let totalBytes = 0;
      for (const [fileName, encoded] of Object.entries(bundle.icons)) {
        if (decodedIcons.length >= 1000) {
          throw new HttpError(400, '备份文件包含过多本地图标');
        }
        const buffer = Buffer.from(encoded, 'base64');
        totalBytes += buffer.length;
        if (totalBytes > 64 * 1024 * 1024) {
          throw new HttpError(400, '备份文件中的本地图标总大小过大');
        }
        decodedIcons.push([fileName, buffer]);
      }
      try {
        for (const [fileName, buffer] of decodedIcons) {
          localIcons.restore(fileName, buffer);
        }
        if (request.mode === 'merge') {
          store.mergeData(bundle.data);
        } else {
          store.replaceData(bundle.data);
        }
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '恢复备份失败');
      }
      status.handleConfigChanged();
      if (request.mode === 'replace') {
        localIcons.removeUnreferenced(referencedLocalIcons());
      }
      res.json({ ok: true });
    }),
  );

  app.patch(
    '/api/settings/line-mode',
    route((req, res) => {
      const input = parseOrThrow(lineModeUpdateSchema, req.body, '线路设置');
      const settings = store.setLineMode(input.lineMode);
      status.handleLineModeChanged();
      res.json({ lineMode: settings.lineMode });
    }),
  );

  app.patch(
    '/api/settings/background',
    route((req, res) => {
      const input = parseOrThrow(backgroundUpdateSchema, req.body, '背景设置');
      const settings = store.setBackgroundUrl(input.backgroundUrl);
      res.json({ backgroundUrl: settings.backgroundUrl });
    }),
  );

  app.patch(
    '/api/settings/branding',
    route((req, res) => {
      const input = parseOrThrow(brandingUpdateSchema, req.body, '站点标识设置');
      store.setBranding(input.panelTitle, input.logoUrl);
      res.json(effectiveBranding(env, store));
    }),
  );

  app.patch(
    '/api/settings/alerts',
    route((req, res) => {
      const input = parseOrThrow(alertUpdateSchema, req.body, '告警设置');
      try {
        parseWebhookHeaders(input.alertWebhookHeaders);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '自定义请求头格式错误');
      }
      const settings = store.setAlertWebhook(
        input.alertWebhookUrl,
        input.alertWebhookToken,
        input.alertWebhookHeaders,
        input.alertWebhookEvents,
      );
      res.json({
        alertWebhookUrl: settings.alertWebhookUrl,
        alertWebhookToken: settings.alertWebhookToken,
        alertWebhookHeaders: settings.alertWebhookHeaders,
        alertWebhookEvents: settings.alertWebhookEvents,
      });
    }),
  );

  app.post(
    '/api/admin/alerts/test',
    route(async (_req, res) => {
      const settings = store.getSettings();
      if (!settings.alertWebhookUrl.trim()) {
        throw new HttpError(400, '请先保存 Webhook URL');
      }
      const payload = {
        event: 'test',
        at: new Date().toISOString(),
        panelTitle: settings.panelTitle || env.panelTitle,
        message: 'TabQuay 状态告警测试',
      };
      const result = await sendWebhook(alertSettingsFrom(settings), payload);
      alertLog.record({
        at: new Date().toISOString(),
        event: 'test',
        tagId: null,
        tagName: null,
        state: null,
        label: null,
        detail: '手动测试 Webhook',
        webhookUrl: settings.alertWebhookUrl,
        ok: result.ok,
        status: result.status,
        error: result.error,
      });
      res.json(result);
    }),
  );

  app.get(
    '/api/admin/alerts/log',
    route((_req, res) => {
      res.json({ entries: alertLog.getEntries().slice(-100).reverse() });
    }),
  );

  app.get(
    '/api/admin/tags/:id/status-history',
    route((req, res) => {
      const id = routeParam(req, 'id');
      if (!store.getTag(id)) {
        throw new HttpError(404, '标签不存在');
      }
      res.json(tagHistory.getTagHistory(id));
    }),
  );

  app.get(
    '/api/admin/containers',
    route(async (_req, res) => {
      res.json(await status.getContainerOptions());
    }),
  );

  app.post(
    '/api/admin/tabs',
    route((req, res) => {
      const input = parseTagOrThrow(req.body);
      if (input.groupId && !store.getGroup(input.groupId)) {
        throw new HttpError(400, '输入无效：分组不存在');
      }
      const tag = store.createTag(input);
      status.handleConfigChanged();
      res.status(201).json(tag);
    }),
  );

  app.put(
    '/api/admin/tabs/:id',
    route((req, res) => {
      const existing = store.getTag(routeParam(req, 'id'));
      if (!existing) {
        throw new HttpError(404, '标签不存在');
      }
      const input = parseTagOrThrow(req.body);
      if (input.groupId && !store.getGroup(input.groupId)) {
        throw new HttpError(400, '输入无效：分组不存在');
      }
      const previousIconUrl = existing.iconUrl;
      const tag = store.updateTag(existing.id, input);
      status.handleConfigChanged();
      removeLocalIconIfUnused(previousIconUrl);
      res.json(tag);
    }),
  );

  app.delete(
    '/api/admin/tabs/:id',
    route((req, res) => {
      const existing = store.getTag(routeParam(req, 'id'));
      if (!existing || !store.deleteTag(existing.id)) {
        throw new HttpError(404, '标签不存在');
      }
      status.handleConfigChanged();
      removeLocalIconIfUnused(existing.iconUrl);
      res.status(204).end();
    }),
  );

  app.post(
    '/api/admin/tabs/batch',
    route((req, res) => {
      const input = parseOrThrow(batchTagActionSchema, req.body, '批量操作');
      try {
        if (input.action === 'delete') {
          const removed = store.deleteTags(input.ids);
          for (const tag of removed) {
            removeLocalIconIfUnused(tag.iconUrl);
          }
        } else if (input.action === 'move') {
          store.batchUpdateTags(input.ids, { groupId: input.groupId });
        } else {
          store.batchUpdateTags(input.ids, { statusMode: input.statusMode });
        }
        status.handleConfigChanged();
        res.json({ tabs: store.getTabs() });
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '批量操作失败');
      }
    }),
  );

  app.post(
    '/api/admin/tabs/reorder',
    route((req, res) => {
      const input = parseOrThrow(reorderSchema, req.body);
      const tabs = store.reorderTags(input.ids);
      res.json({ tabs });
    }),
  );

  app.post(
    '/api/admin/groups',
    route((req, res) => {
      const input = parseOrThrow(groupInputSchema, req.body, '分组');
      try {
        const group = store.createGroup(input.name, input.openMode);
        res.status(201).json(group);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '创建分组失败');
      }
    }),
  );

  app.put(
    '/api/admin/groups/:id',
    route((req, res) => {
      const id = routeParam(req, 'id');
      if (!store.getGroup(id)) {
        throw new HttpError(404, '分组不存在');
      }
      const input = parseOrThrow(groupInputSchema, req.body, '分组');
      try {
        const group = store.updateGroup(id, input.name, input.openMode);
        res.json(group);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '更新分组失败');
      }
    }),
  );

  app.delete(
    '/api/admin/groups/:id',
    route((req, res) => {
      if (!store.deleteGroup(routeParam(req, 'id'))) {
        throw new HttpError(404, '分组不存在');
      }
      res.status(204).end();
    }),
  );

  app.post(
    '/api/admin/groups/reorder',
    route((req, res) => {
      const input = parseOrThrow(groupReorderSchema, req.body, '分组排序');
      try {
        const groups = store.reorderGroups(input.ids);
        res.json({ groups });
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : '分组排序失败');
      }
    }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: '接口不存在' });
  });

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    if (req.session?.user && !isAuthenticated(req)) {
      req.session = null;
    }
    const isLogin = req.path === '/login';
    const user = isAuthenticated(req);
    if (!user && !isLogin) {
      res.redirect(302, `/login?redirect=${encodeURIComponent(req.originalUrl)}`);
      return;
    }
    if (user && isLogin) {
      const target = safeRedirectPath(req.query.redirect) ?? '/';
      res.redirect(302, target);
      return;
    }

    if (!fs.existsSync(indexFile)) {
      next(new Error('前端资源尚未构建，请先执行 npm run build'));
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(indexFile);
  });

  app.use(
    (
      error: unknown,
      req: Request,
      res: Response,
      next: NextFunction,
    ): void => {
      if (res.headersSent) {
        next(error);
        return;
      }
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      if (error instanceof SyntaxError && 'body' in error) {
        res.status(400).json({ error: '请求体不是有效的 JSON' });
        return;
      }
      if (
        error &&
        typeof error === 'object' &&
        'type' in error &&
        (error as { type?: unknown }).type === 'entity.too.large'
      ) {
        res.status(413).json({ error: '请求体过大，图标文件不能超过 2MB' });
        return;
      }

      console.error(`[server] ${req.method} ${req.path}:`, error);
      if (req.path.startsWith('/api/')) {
        res.status(500).json({ error: '服务器内部错误' });
      } else {
        res.status(500).type('text/plain').send('服务器内部错误');
      }
    },
  );

  return app;
}
