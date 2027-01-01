const FRAME_CHECK_TIMEOUT_MS = 8_000;
const MAX_META_REFRESH_HOPS = 3;
const MAX_HTML_BYTES = 256 * 1024;
const USER_AGENT = 'TabQuay/2.0';

export interface FrameEmbeddingResult {
  blocked: boolean;
  reason: string;
}

interface FetchedPage {
  headers: Headers;
  finalUrl: string;
  html: string;
}

export function normalizeFrameOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function sourceMatchesOrigin(source: string, appOrigin: string, targetOrigin: string): boolean {
  const token = source.trim();
  if (!token) {
    return false;
  }
  const lower = token.toLowerCase();
  if (lower === "'none'") {
    return false;
  }
  if (lower === "'self'") {
    return appOrigin === targetOrigin;
  }
  if (lower === '*') {
    return true;
  }
  if (/^[a-z][a-z0-9+.-]*:$/i.test(token)) {
    return new URL(appOrigin).protocol === lower;
  }
  let candidate = token;
  if (candidate.startsWith('//')) {
    candidate = `${new URL(targetOrigin).protocol}${candidate}`;
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `${new URL(targetOrigin).protocol}//${candidate}`;
  }
  try {
    const sourceUrl = new URL(candidate);
    const app = new URL(appOrigin);
    const sourceHost = sourceUrl.hostname.toLowerCase();
    const appHost = app.hostname.toLowerCase();
    const hostMatches = sourceHost.startsWith('*.')
      ? appHost.endsWith(sourceHost.slice(1))
      : sourceHost === appHost;
    return (
      hostMatches &&
      sourceUrl.protocol === app.protocol &&
      sourceUrl.port === app.port
    );
  } catch {
    return false;
  }
}

function cspFrameAncestors(
  csp: string,
  appOrigin: string,
  targetOrigin: string,
): { found: boolean; blockedReason: string | null } {
  let found = false;
  for (const policy of csp.split(',').map((value) => value.trim()).filter(Boolean)) {
    const directives = policy.split(';').map((value) => value.trim()).filter(Boolean);
    const frameAncestors = directives.find(
      (directive) => directive.split(/\s+/)[0]?.toLowerCase() === 'frame-ancestors',
    );
    if (!frameAncestors) {
      continue;
    }
    found = true;
    const tokens = frameAncestors.split(/\s+/).slice(1);
    const allows = tokens.length > 0 && tokens.some((token) =>
      sourceMatchesOrigin(token, appOrigin, targetOrigin),
    );
    if (!allows) {
      return { found: true, blockedReason: `Content-Security-Policy: ${frameAncestors}` };
    }
  }
  return { found, blockedReason: null };
}

function xFrameOptionsReason(
  xfo: string,
  appOrigin: string,
  targetOrigin: string,
): string | null {
  for (const raw of xfo.split(',').map((value) => value.trim()).filter(Boolean)) {
    const upper = raw.toUpperCase();
    if (upper === 'DENY') {
      return 'X-Frame-Options: DENY';
    }
    if (upper === 'SAMEORIGIN') {
      if (appOrigin !== targetOrigin) {
        return 'X-Frame-Options: SAMEORIGIN';
      }
      continue;
    }
    if (upper.startsWith('ALLOW-FROM ')) {
      const allowed = normalizeFrameOrigin(raw.slice('ALLOW-FROM '.length));
      if (allowed !== appOrigin) {
        return `X-Frame-Options: ${raw}`;
      }
    }
  }
  return null;
}

function frameBlockedReason(headers: Headers, finalUrl: string, appOrigin: string): string | null {
  let targetOrigin: string;
  try {
    targetOrigin = new URL(finalUrl).origin;
  } catch {
    return null;
  }
  const csp = headers.get('content-security-policy');
  if (csp) {
    const result = cspFrameAncestors(csp, appOrigin, targetOrigin);
    if (result.found) {
      return result.blockedReason;
    }
  }
  const xfo = headers.get('x-frame-options');
  return xfo ? xFrameOptionsReason(xfo, appOrigin, targetOrigin) : null;
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      break;
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

async function fetchPage(url: string): Promise<FetchedPage> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FRAME_CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        'User-Agent': USER_AGENT,
      },
    });
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    let html = '';
    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      html = await readTextLimited(response, MAX_HTML_BYTES);
    } else {
      await response.body?.cancel();
    }
    return {
      headers: response.headers,
      finalUrl: response.url || url,
      html,
    };
  } finally {
    clearTimeout(timer);
  }
}

function metaRefreshTarget(html: string, baseUrl: string): string | null {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    if (!/\bhttp-equiv\s*=\s*(?:"refresh"|'refresh'|refresh)/i.test(tag)) {
      continue;
    }
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const content = contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3] ?? '';
    const urlMatch = content.match(/url\s*=\s*(?:"([^"]*)"|'([^']*)'|([^;\s]+))/i);
    const rawTarget = urlMatch?.[1] ?? urlMatch?.[2] ?? urlMatch?.[3] ?? '';
    if (!rawTarget) {
      continue;
    }
    try {
      const target = new URL(rawTarget, baseUrl);
      if (target.protocol === 'http:' || target.protocol === 'https:') {
        return target.href;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export async function checkFrameEmbedding(
  url: string,
  appOrigin: string,
): Promise<FrameEmbeddingResult> {
  const normalizedOrigin = normalizeFrameOrigin(appOrigin);
  if (!normalizedOrigin) {
    throw new Error('无效的面板地址');
  }
  let currentUrl = url;
  const seen = new Set<string>();
  for (let hop = 0; hop <= MAX_META_REFRESH_HOPS; hop += 1) {
    if (seen.has(currentUrl)) {
      break;
    }
    seen.add(currentUrl);
    let page: FetchedPage;
    try {
      page = await fetchPage(currentUrl);
    } catch {
      return { blocked: false, reason: '' };
    }
    const reason = frameBlockedReason(page.headers, page.finalUrl, normalizedOrigin);
    if (reason) {
      return { blocked: true, reason };
    }
    const next = page.html ? metaRefreshTarget(page.html, page.finalUrl) : null;
    if (!next || next === currentUrl) {
      break;
    }
    currentUrl = next;
  }
  return { blocked: false, reason: '' };
}
