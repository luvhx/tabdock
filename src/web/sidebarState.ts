const COLLAPSED_GROUPS_KEY = 'tabquay.sidebarCollapsedGroups.v1';
const PINNED_TAGS_KEY = 'tabquay.pinnedTags.v1';

function loadStringList(key: string): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((value): value is string => typeof value === 'string' && value.length > 0);
  } catch {
    return [];
  }
}

function saveStringList(key: string, values: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Sidebar preferences are best-effort.
  }
}

export function loadCollapsedGroupIds(): string[] {
  return loadStringList(COLLAPSED_GROUPS_KEY);
}

export function saveCollapsedGroupIds(ids: string[]): void {
  saveStringList(COLLAPSED_GROUPS_KEY, ids);
}

export function loadPinnedTagIds(): string[] {
  return loadStringList(PINNED_TAGS_KEY);
}

export function savePinnedTagIds(ids: string[]): void {
  saveStringList(PINNED_TAGS_KEY, ids);
}
