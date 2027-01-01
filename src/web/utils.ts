import type { Group, LineMode, Tag, TagStatusState } from './types';

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

export function formatBytes(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }

  let amount = Math.max(0, value);
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  const precision = unitIndex === 0 ? 0 : digits;
  return `${amount.toFixed(precision)} ${BYTE_UNITS[unitIndex]}`;
}

export function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${formatBytes(value)}/s`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(1)}%`;
}

export function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const totalMinutes = Math.floor(seconds / 60);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days} 天 ${hours} 小时`;
  }
  if (hours > 0) {
    return `${hours} 小时 ${minutes} 分钟`;
  }
  return `${minutes} 分钟`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function currentTagUrl(tag: Pick<Tag, 'urlPrimary' | 'urlBackup'>, lineMode: LineMode): string {
  if (lineMode === 'backup' && tag.urlBackup) {
    return tag.urlBackup;
  }
  return tag.urlPrimary;
}

export function urlHost(value: string): string {
  try {
    return new URL(value).host;
  } catch {
    return value;
  }
}

export interface TagGroup {
  id: string | null;
  title: string | null;
  tags: Tag[];
}

export function groupTags(tabs: Tag[], groups: Group[] = []): TagGroup[] {
  if (tabs.length === 0) {
    return [];
  }

  const tagsByGroup = new Map<string, Tag[]>();
  const ungrouped: Tag[] = [];
  const knownGroupIds = new Set(groups.map((group) => group.id));

  for (const tag of tabs) {
    if (!tag.groupId || !knownGroupIds.has(tag.groupId)) {
      ungrouped.push(tag);
      continue;
    }

    const existing = tagsByGroup.get(tag.groupId);
    if (existing) {
      existing.push(tag);
    } else {
      tagsByGroup.set(tag.groupId, [tag]);
    }
  }

  const result: TagGroup[] = [];
  for (const group of groups) {
    const groupTabs = tagsByGroup.get(group.id);
    if (groupTabs?.length) {
      result.push({ id: group.id, title: group.name, tags: groupTabs });
    }
  }

  if (ungrouped.length) {
    result.push({
      id: null,
      title: result.length > 0 ? '未分组' : null,
      tags: ungrouped,
    });
  }

  return result;
}

export function statusLabel(state: TagStatusState | undefined): string {
  switch (state) {
    case 'up':
      return '运行正常';
    case 'warn':
      return '需要关注';
    case 'down':
      return '服务异常';
    case 'unknown':
      return '状态未知';
    default:
      return '未启用状态';
  }
}

export function initialForName(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

const ICON_COLORS = [
  ['#0f766e', '#14b8a6'],
  ['#1d4ed8', '#38bdf8'],
  ['#6d28d9', '#a78bfa'],
  ['#9d174d', '#fb7185'],
  ['#92400e', '#fbbf24'],
  ['#155e75', '#22d3ee'],
];

export function iconGradient(name: string): string {
  let hash = 0;
  for (const char of name) {
    hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  }
  const [from, to] = ICON_COLORS[hash % ICON_COLORS.length];
  return `linear-gradient(135deg, ${from}, ${to})`;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
