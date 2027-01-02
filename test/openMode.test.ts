import { describe, expect, it } from 'vitest';
import { resolveTagOpenMode, shouldOpenTagExternally } from '../src/web/openMode.js';
import type { Group, Tag } from '../src/web/types.js';

const tag = (openMode: Tag['openMode']): Tag => ({
  id: 'tag-1',
  name: 'Service',
  groupId: 'group-1',
  iconUrl: '',
  urlPrimary: 'https://service.sock.moe',
  urlBackup: 'https://service.m1x.moe',
  statusMode: 'none',
  containers: [],
  openMode,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const groups: Group[] = [{ id: 'group-1', name: 'Group', openMode: 'new-window' }];

describe('tag open modes', () => {
  it('inherits the group default when the tag uses inherit', () => {
    expect(resolveTagOpenMode(tag('inherit'), groups)).toBe('new-window');
    expect(resolveTagOpenMode(tag('iframe'), groups)).toBe('iframe');
  });

  it('opens new-window tags externally regardless of site', () => {
    expect(shouldOpenTagExternally(tag('new-window'), groups, 'primary', 'https://tabquay.m1x.moe')).toBe(true);
  });

  it('only opens auto tags externally when the target is cross-site', () => {
    expect(shouldOpenTagExternally(tag('auto'), [], 'primary', 'https://tabquay.m1x.moe')).toBe(true);
    expect(shouldOpenTagExternally(tag('auto'), [], 'backup', 'https://tabquay.m1x.moe')).toBe(false);
  });
});
