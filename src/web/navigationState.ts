const RECENT_STORAGE_KEY = 'tabquay.recentTags.v1';
const LAST_TAG_STORAGE_KEY = 'tabquay.lastTag.v1';
const RECENT_LIMIT = 6;

export function loadRecentTagIds(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

export function rememberRecentTag(id: string, current: string[]): string[] {
  const next = [id, ...current.filter((item) => item !== id)].slice(0, RECENT_LIMIT);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Recent tags are a convenience; keep the in-memory value if storage fails.
  }
  return next;
}

export function readLastTagId(): string | null {
  try {
    const value = window.localStorage.getItem(LAST_TAG_STORAGE_KEY);
    return value && value.length <= 100 ? value : null;
  } catch {
    return null;
  }
}

export function writeLastTagId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(LAST_TAG_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(LAST_TAG_STORAGE_KEY);
    }
  } catch {
    // Ignore unavailable local storage.
  }
}
