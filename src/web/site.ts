const DISMISSED_HINTS_KEY = 'tabquay.crossSiteHints.v1';
const MAX_DISMISSED_HINTS = 100;

function normalizedHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '');
}

export function siteKey(hostname: string): string {
  const host = normalizedHostname(hostname);
  if (
    !host ||
    host === 'localhost' ||
    host.includes(':') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    !host.includes('.')
  ) {
    return host;
  }
  const parts = host.split('.');
  return parts.slice(-2).join('.');
}

export function isCrossSiteUrl(panelUrl: string, targetUrl: string): boolean {
  try {
    const panel = new URL(panelUrl);
    const target = new URL(targetUrl);
    if (panel.protocol !== target.protocol) {
      return true;
    }
    return siteKey(panel.hostname) !== siteKey(target.hostname);
  } catch {
    return false;
  }
}

export function crossSiteHintKey(tagId: string, targetUrl: string): string {
  try {
    const target = new URL(targetUrl);
    return `${tagId}|${target.protocol}//${target.host}`;
  } catch {
    return tagId;
  }
}

export function loadDismissedCrossSiteHints(): string[] {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(DISMISSED_HINTS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .slice(-MAX_DISMISSED_HINTS);
  } catch {
    return [];
  }
}

export function rememberDismissedCrossSiteHint(key: string, current: string[]): string[] {
  const next = [...new Set([key, ...current])].slice(0, MAX_DISMISSED_HINTS);
  try {
    window.sessionStorage.setItem(DISMISSED_HINTS_KEY, JSON.stringify(next));
  } catch {
    // Dismissing a hint is best-effort.
  }
  return next;
}
