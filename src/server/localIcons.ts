import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeSearchTerm, type IconSearchResponse } from './icons.js';

const MAX_ICON_BYTES = 2 * 1024 * 1024;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const ICON_FETCH_TIMEOUT_MS = 12_000;
const PAGE_FETCH_TIMEOUT_MS = 12_000;
const MAX_CANDIDATES = 8;
const MAX_CANDIDATE_ATTEMPTS = 12;
const PENDING_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_SETS = 8;
const ICON_EXTENSIONS = new Set(['svg', 'png', 'jpg', 'jpeg', 'webp', 'ico', 'gif']);
const ICON_CONTENT_TYPES: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  gif: 'image/gif',
};

export interface LocalIconResult {
  iconUrl: string;
  name: string;
}

export interface LocalIconCandidate {
  index: number;
  label: string;
  type: string;
  sizes: string;
  previewUrl: string;
}

export interface LocalIconCandidateSet {
  token: string;
  candidates: LocalIconCandidate[];
}

interface DetectedIcon {
  ext: string;
  contentType: string;
}

interface CandidateDescriptor {
  url: string;
  label: string;
  sizes: string;
  score: number;
}

interface StoredCandidate {
  label: string;
  sizes: string;
  type: string;
  ext: string;
  buffer: Buffer;
}

interface PendingCandidateSet {
  candidates: StoredCandidate[];
  nameHint: string;
  expiresAt: number;
}

function isPng(buffer: Buffer): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  );
}

function isJpeg(buffer: Buffer): boolean {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

function isIco(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x00 &&
    buffer[1] === 0x00 &&
    buffer[2] === 0x01 &&
    buffer[3] === 0x00
  );
}

function isGif(buffer: Buffer): boolean {
  const signature = buffer.subarray(0, 6).toString('ascii');
  return signature === 'GIF87a' || signature === 'GIF89a';
}

function assertSafeSvg(text: string): void {
  if (
    /<script\b/i.test(text) ||
    /\son[a-z]+\s*=/i.test(text) ||
    /javascript:/i.test(text) ||
    /<foreignObject\b/i.test(text) ||
    /<(?:iframe|object|embed)\b/i.test(text) ||
    /<!ENTITY\b/i.test(text)
  ) {
    throw new Error('SVG 文件包含不支持的内容');
  }
}

function detectIcon(buffer: Buffer): DetectedIcon | null {
  if (!buffer.length) {
    return null;
  }
  if (isPng(buffer)) {
    return { ext: 'png', contentType: 'image/png' };
  }
  if (isJpeg(buffer)) {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }
  if (isWebp(buffer)) {
    return { ext: 'webp', contentType: 'image/webp' };
  }
  if (isIco(buffer)) {
    return { ext: 'ico', contentType: 'image/x-icon' };
  }
  if (isGif(buffer)) {
    return { ext: 'gif', contentType: 'image/gif' };
  }
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const head = text.slice(0, 4096);
  if (
    /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!DOCTYPE[\s\S]*?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(
      head,
    )
  ) {
    assertSafeSvg(text);
    return { ext: 'svg', contentType: 'image/svg+xml' };
  }
  return null;
}

function safeBaseName(value: string): string {
  const leaf = value.trim().split(/[\\/]/).pop() ?? '';
  const withoutExtension = leaf.replace(/\.[^.]+$/, '');
  return (
    withoutExtension
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || ''
  );
}

function displayNameForFile(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '');
  return withoutExtension.split('--')[0] || 'icon';
}

function isSafeFileName(fileName: string): boolean {
  if (!/^[a-z0-9][a-z0-9-]*(?:--[a-f0-9]{8})?\.(?:svg|png|jpe?g|webp|ico|gif)$/i.test(fileName)) {
    return false;
  }
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return ICON_EXTENSIONS.has(extension);
}

function contentTypeForFile(fileName: string): string {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return ICON_CONTENT_TYPES[extension] ?? 'application/octet-stream';
}

function localIconUrl(fileName: string): string {
  return `/api/public/icons/local/${encodeURIComponent(fileName)}`;
}

export function localIconFileName(iconUrl: string): string | null {
  const prefix = '/api/public/icons/local/';
  if (!iconUrl.startsWith(prefix)) {
    return null;
  }
  const raw = iconUrl.slice(prefix.length);
  if (!raw || raw.includes('/') || raw.includes('?') || raw.includes('#')) {
    return null;
  }
  try {
    const fileName = decodeURIComponent(raw);
    return isSafeFileName(fileName) ? fileName : null;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseHtmlAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const inner = tag.replace(/^<\s*link\b/i, '').replace(/\/?\s*>$/, '');
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(inner))) {
    const name = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    if (name) {
      attributes[name] = decodeHtmlEntities(value);
    }
  }
  return attributes;
}

function extractIconCandidates(html: string, baseUrl: string): CandidateDescriptor[] {
  const candidates = new Map<string, CandidateDescriptor>();
  const linkPattern = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkPattern.exec(html))) {
    const attributes = parseHtmlAttributes(match[0]);
    const rel = (attributes.rel ?? '').toLowerCase();
    const href = (attributes.href ?? '').trim();
    if (!href || !rel.includes('icon') || rel.includes('mask-icon')) {
      continue;
    }
    let resolved: URL;
    try {
      resolved = new URL(href, baseUrl);
    } catch {
      continue;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      continue;
    }
    const type = (attributes.type ?? '').toLowerCase();
    const isSvg = type.includes('svg') || resolved.pathname.toLowerCase().endsWith('.svg');
    let score = rel.includes('apple-touch-icon') ? 30 : 10;
    if (isSvg) {
      score += 8;
    }
    const sizes = [...(attributes.sizes ?? '').matchAll(/(\d+)x(\d+)/gi)];
    const largest = sizes.reduce((max, item) => Math.max(max, Number(item[1])), 0);
    score += Math.min(largest, 512) / 128;
    const label = rel.includes('apple-touch-icon')
      ? 'Apple Touch Icon'
      : isSvg
        ? 'SVG 站点图标'
        : '站点图标';
    const descriptor: CandidateDescriptor = {
      url: resolved.href,
      label,
      sizes: (attributes.sizes ?? '').trim(),
      score,
    };
    const existing = candidates.get(resolved.href);
    if (!existing || descriptor.score > existing.score) {
      candidates.set(resolved.href, descriptor);
    }
  }
  return [...candidates.values()].sort((left, right) => right.score - left.score);
}

function fallbackIconCandidates(baseUrl: string): CandidateDescriptor[] {
  return [
    {
      url: new URL('/apple-touch-icon.png', baseUrl).href,
      label: 'apple-touch-icon.png',
      sizes: '',
      score: 0,
    },
    {
      url: new URL('/favicon.ico', baseUrl).href,
      label: 'favicon.ico',
      sizes: '',
      score: 0,
    },
  ];
}
async function fetchWithTimeout(
  url: string,
  init: Parameters<typeof fetch>[1] = {},
  timeoutMs = ICON_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<Buffer> {
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw new Error('图标文件或页面过大');
  }
  return buffer;
}

async function fetchIconCandidate(descriptor: CandidateDescriptor): Promise<StoredCandidate> {
  const response = await fetchWithTimeout(
    descriptor.url,
    { headers: { Accept: 'image/*,*/*;q=0.5', 'User-Agent': 'TabQuay/2.0' } },
    PAGE_FETCH_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw new Error(`图标地址返回 HTTP ${response.status}`);
  }
  const buffer = await readLimitedBody(response, MAX_ICON_BYTES);
  const detected = detectIcon(buffer);
  if (!detected) {
    throw new Error('图标地址返回的内容不是支持的图标');
  }
  return {
    label: descriptor.label,
    sizes: descriptor.sizes,
    type: detected.contentType,
    ext: detected.ext,
    buffer,
  };
}

async function validateIconCandidates(descriptors: CandidateDescriptor[]): Promise<StoredCandidate[]> {
  const results = await Promise.all(
    descriptors.slice(0, MAX_CANDIDATE_ATTEMPTS).map(async (descriptor) => {
      try {
        return await fetchIconCandidate(descriptor);
      } catch {
        return null;
      }
    }),
  );
  return results.filter((candidate): candidate is StoredCandidate => candidate !== null).slice(0, MAX_CANDIDATES);
}

export class LocalIconStore {
  private readonly pendingCandidates = new Map<string, PendingCandidateSet>();

  constructor(private readonly directory: string) {}

  private ensureDirectory(): void {
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
  }

  private writeIcon(buffer: Buffer, ext: string, nameHint: string): LocalIconResult {
    this.ensureDirectory();
    const base = safeBaseName(nameHint) || 'icon';
    const fileName = `${base}--${randomUUID().slice(0, 8)}.${ext}`;
    const filePath = path.join(this.directory, fileName);
    const tempPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, buffer, { mode: 0o600 });
    fs.renameSync(tempPath, filePath);
    return {
      iconUrl: localIconUrl(fileName),
      name: displayNameForFile(fileName),
    };
  }

  save(buffer: Buffer, nameHint: string): LocalIconResult {
    if (buffer.length > MAX_ICON_BYTES) {
      throw new Error('图标文件不能超过 2MB');
    }
    const detected = detectIcon(buffer);
    if (!detected) {
      throw new Error('仅支持 SVG、PNG、JPEG、WebP、ICO 或 GIF 图标');
    }
    return this.writeIcon(buffer, detected.ext, nameHint);
  }

  read(fileName: string): { body: Buffer; contentType: string } | null {
    if (!isSafeFileName(fileName)) {
      return null;
    }
    const filePath = path.join(this.directory, fileName);
    try {
      const body = fs.readFileSync(filePath);
      return { body, contentType: contentTypeForFile(fileName) };
    } catch {
      return null;
    }
  }

  remove(fileName: string): boolean {
    if (!isSafeFileName(fileName)) {
      return false;
    }
    try {
      fs.unlinkSync(path.join(this.directory, fileName));
      return true;
    } catch {
      return false;
    }
  }

  list(): string[] {
    try {
      return fs
        .readdirSync(this.directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && isSafeFileName(entry.name))
        .map((entry) => entry.name)
        .sort();
    } catch {
      return [];
    }
  }

  restore(fileName: string, buffer: Buffer): void {
    if (!isSafeFileName(fileName) || buffer.length > MAX_ICON_BYTES) {
      throw new Error(`无效的本地图标文件：${fileName}`);
    }
    const detected = detectIcon(buffer);
    if (!detected) {
      throw new Error(`本地图标内容无效：${fileName}`);
    }
    const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
    const compatible =
      detected.ext === extension ||
      (detected.ext === 'jpg' && extension === 'jpeg') ||
      (detected.ext === 'jpeg' && extension === 'jpg');
    if (!compatible) {
      throw new Error(`本地图标扩展名与内容不匹配：${fileName}`);
    }
    this.ensureDirectory();
    const filePath = path.join(this.directory, fileName);
    const tempPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, buffer, { mode: 0o600 });
    fs.renameSync(tempPath, filePath);
  }

  removeUnreferenced(referenced: ReadonlySet<string>): string[] {
    let fileNames: string[] = [];
    try {
      fileNames = fs
        .readdirSync(this.directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && isSafeFileName(entry.name))
        .map((entry) => entry.name);
    } catch {
      return [];
    }
    const removed: string[] = [];
    for (const fileName of fileNames) {
      if (referenced.has(fileName)) {
        continue;
      }
      if (this.remove(fileName)) {
        removed.push(fileName);
      }
    }
    return removed.sort();
  }

  search(query: string, limit = 72): IconSearchResponse {
    const normalized = normalizeSearchTerm(query);
    let fileNames: string[] = [];
    try {
      fileNames = fs
        .readdirSync(this.directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && isSafeFileName(entry.name))
        .map((entry) => entry.name);
    } catch {
      return { icons: [], total: 0 };
    }
    const matches = fileNames
      .map((fileName) => ({
        fileName,
        displayName: displayNameForFile(fileName),
      }))
      .filter(({ fileName, displayName }) => {
        if (!normalized) {
          return true;
        }
        return (
          normalizeSearchTerm(displayName).includes(normalized) ||
          normalizeSearchTerm(fileName).includes(normalized)
        );
      })
      .sort((left, right) => left.displayName.localeCompare(right.displayName));
    const icons = matches.slice(0, Math.min(Math.max(limit, 1), 96)).map(({ fileName, displayName }) => ({
      id: `local:${fileName}`,
      name: displayName,
      url: localIconUrl(fileName),
      previewUrl: localIconUrl(fileName),
      collection: '本地图标',
      source: 'local' as const,
    }));
    return { icons, total: matches.length };
  }

  private prunePendingCandidates(): void {
    const now = Date.now();
    for (const [token, pending] of this.pendingCandidates) {
      if (pending.expiresAt <= now) {
        this.pendingCandidates.delete(token);
      }
    }
  }

  private rememberCandidates(candidates: StoredCandidate[], nameHint: string): LocalIconCandidateSet {
    this.prunePendingCandidates();
    while (this.pendingCandidates.size >= MAX_PENDING_SETS) {
      const oldest = this.pendingCandidates.keys().next().value;
      if (!oldest) {
        break;
      }
      this.pendingCandidates.delete(oldest);
    }
    const token = randomUUID().replace(/-/g, '');
    this.pendingCandidates.set(token, {
      candidates,
      nameHint,
      expiresAt: Date.now() + PENDING_TTL_MS,
    });
    return {
      token,
      candidates: candidates.map((candidate, index) => ({
        index,
        label: candidate.label,
        type: candidate.type,
        sizes: candidate.sizes,
        previewUrl: `/api/admin/icons/candidates/${token}/${index}`,
      })),
    };
  }

  async fetchCandidates(url: string, nameHint = ''): Promise<LocalIconCandidateSet> {
    const target = new URL(url);
    const hostName = target.hostname;
    const hostLabel = hostName.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'icon';
    let response: Response;
    try {
      response = await fetchWithTimeout(
        target.href,
        {
          headers: {
            Accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.8',
            'User-Agent': 'TabQuay/2.0',
          },
          redirect: 'follow',
        },
        PAGE_FETCH_TIMEOUT_MS,
      );
    } catch {
      throw new Error('无法访问标签 URL');
    }
    if (!response.ok) {
      throw new Error(`标签地址返回 HTTP ${response.status}`);
    }
    const pageBuffer = await readLimitedBody(response, MAX_PAGE_BYTES);
    const directIcon = detectIcon(pageBuffer);
    if (directIcon) {
      const hint = safeBaseName(nameHint) || hostLabel;
      return this.rememberCandidates(
        [
          {
            label: '标签 URL 图片',
            sizes: '',
            type: directIcon.contentType,
            ext: directIcon.ext,
            buffer: pageBuffer,
          },
        ],
        hint,
      );
    }
    const html = pageBuffer.toString('utf8');
    if (!/<html[\s>]|<link\b|<body[\s>]/i.test(html)) {
      throw new Error('标签 URL 未返回网页或支持的图片');
    }
    const finalUrl = response.url || target.href;
    const explicit = extractIconCandidates(html, finalUrl);
    let candidates = explicit.length ? await validateIconCandidates(explicit) : [];
    if (!candidates.length) {
      candidates = await validateIconCandidates(fallbackIconCandidates(finalUrl));
    }
    if (!candidates.length) {
      throw new Error('未在标签页面找到可用图标');
    }
    const hint = safeBaseName(nameHint) || hostLabel;
    return this.rememberCandidates(candidates, hint);
  }

  getCandidate(token: string, index: number): { body: Buffer; contentType: string } | null {
    this.prunePendingCandidates();
    const pending = this.pendingCandidates.get(token);
    if (!pending || !Number.isInteger(index) || index < 0 || index >= pending.candidates.length) {
      return null;
    }
    const candidate = pending.candidates[index]!;
    return { body: candidate.buffer, contentType: candidate.type };
  }

  saveCandidate(token: string, index: number): LocalIconResult {
    this.prunePendingCandidates();
    const pending = this.pendingCandidates.get(token);
    if (!pending || !Number.isInteger(index) || index < 0 || index >= pending.candidates.length) {
      throw new Error('候选图标已过期，请重新获取');
    }
    const candidate = pending.candidates[index]!;
    const result = this.writeIcon(candidate.buffer, candidate.ext, pending.nameHint);
    this.pendingCandidates.delete(token);
    return result;
  }

  discardCandidates(token: string): void {
    this.prunePendingCandidates();
    this.pendingCandidates.delete(token);
  }

}
