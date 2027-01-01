import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export interface OnePanelEnv {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
}

export interface AppEnv {
  nodeEnv: string;
  host: string;
  port: number;
  dataDir: string;
  configFile: string;
  webDistDir: string;
  panelTitle: string;
  username: string;
  password: string;
  sessionSecret: string;
  sessionSecretGenerated: boolean;
  trustProxy: number;
  onepanel: OnePanelEnv;
  systemPollMs: number;
  containerPollMs: number;
  httpPollMs: number;
}

function readSecret(name: string, options: { preserveWhitespace?: boolean } = {}): string {
  const direct = process.env[name];
  const file = process.env[`${name}_FILE`];

  if (file && file.trim() !== '') {
    const value = fs.readFileSync(file, 'utf8');
    return options.preserveWhitespace ? value.replace(/\r?\n$/, '') : value.trim();
  }

  const value = direct ?? '';
  return options.preserveWhitespace ? value : value.trim();
}

function numberEnv(name: string, fallback: number, minimum = 0): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < minimum) {
    throw new Error(`${name} 必须是大于等于 ${minimum} 的数字`);
  }
  return Math.floor(parsed);
}

function normalizePanelTitle(value: string | undefined): string {
  const normalized = (value ?? '').replace(/TabDock/gi, 'TabQuay').trim().slice(0, 80);
  return normalized || 'TabQuay';
}

export function loadEnv(): AppEnv {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const port = numberEnv('PORT', 8090, 1);
  const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), 'data'));
  const password = readSecret('PANEL_PASSWORD', { preserveWhitespace: true });

  if (!password) {
    throw new Error('未配置 PANEL_PASSWORD（或 PANEL_PASSWORD_FILE）。请在环境变量或 .env 中设置登录密码。');
  }
  if (password === 'replace-with-a-long-strong-password') {
    throw new Error('请先将 .env 中的 PANEL_PASSWORD 从示例占位符改为真实密码');
  }

  const username = (process.env.PANEL_USERNAME ?? 'admin').trim() || 'admin';
  const generated = !process.env.SESSION_SECRET && !process.env.SESSION_SECRET_FILE;
  const sessionSecret = generated
    ? randomBytes(32).toString('hex')
    : readSecret('SESSION_SECRET');

  if (!sessionSecret) {
    throw new Error('SESSION_SECRET 不能为空');
  }
  if (sessionSecret === 'replace-with-a-long-random-secret') {
    throw new Error('请将 SESSION_SECRET 从示例占位符改掉，可用 openssl rand -hex 32 生成');
  }

  const baseUrl = readSecret('ONEPANEL_BASE_URL').replace(/\/+$/, '');
  const rawApiKey = readSecret('ONEPANEL_API_KEY');
  const apiKey = rawApiKey === 'replace-with-1panel-api-key' ? '' : rawApiKey;

  return {
    nodeEnv,
    host: process.env.HOST?.trim() || '0.0.0.0',
    port,
    dataDir,
    configFile: path.join(dataDir, 'config.json'),
    webDistDir: path.resolve(process.env.WEB_DIST_DIR ?? path.join(process.cwd(), 'dist', 'web')),
    panelTitle: normalizePanelTitle(process.env.PANEL_TITLE),
    username,
    password,
    sessionSecret,
    sessionSecretGenerated: generated,
    trustProxy: numberEnv('TRUST_PROXY', 0, 0),
    onepanel: {
      baseUrl,
      apiKey,
      timeoutMs: numberEnv('ONEPANEL_TIMEOUT_MS', 6000, 500),
    },
    systemPollMs: numberEnv('SYSTEM_POLL_MS', 5000, 1000),
    containerPollMs: numberEnv('CONTAINER_POLL_MS', 15000, 2000),
    httpPollMs: numberEnv('HTTP_POLL_MS', 30000, 5000),
  };
}
