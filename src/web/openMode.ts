import type { Group, LineMode, OpenMode, Tag, TagOpenMode } from './types';
import { currentTagUrl } from './utils';
import { isCrossSiteUrl } from './site';

export const OPEN_MODE_LABELS: Record<OpenMode, string> = {
  iframe: '在面板中打开',
  'new-window': '始终在新窗口打开',
  auto: '跨站时自动新窗口',
};

export const TAG_OPEN_MODE_LABELS: Record<TagOpenMode, string> = {
  inherit: '跟随分组',
  ...OPEN_MODE_LABELS,
};

export function resolveTagOpenMode(tag: Pick<Tag, 'openMode' | 'groupId'>, groups: Group[]): OpenMode {
  if (tag.openMode !== 'inherit') {
    return tag.openMode;
  }
  const group = groups.find((item) => item.id === tag.groupId);
  return group?.openMode ?? 'iframe';
}

export function shouldOpenTagExternally(
  tag: Pick<Tag, 'openMode' | 'groupId' | 'urlPrimary' | 'urlBackup'>,
  groups: Group[],
  lineMode: LineMode,
  panelOrigin: string,
): boolean {
  const mode = resolveTagOpenMode(tag, groups);
  if (mode === 'new-window') {
    return true;
  }
  if (mode === 'auto') {
    return isCrossSiteUrl(panelOrigin, currentTagUrl(tag, lineMode));
  }
  return false;
}
