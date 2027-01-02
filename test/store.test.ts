import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  backgroundUpdateSchema,
  brandingUpdateSchema,
  groupInputSchema,
  tagInputSchema,
} from '../src/server/schemas.js';
import { ConfigStore } from '../src/server/store.js';
import type { TagInput } from '../src/server/types.js';

const baseInput: TagInput = {
  name: 'NAS',
  groupId: null,
  iconUrl: 'https://example.com/icon.png',
  urlPrimary: 'http://192.168.1.10',
  urlBackup: 'https://nas.example.com',
  statusMode: 'onepanel',
  containers: ['nas', 'nas-db'],
};

function legacyTag(id: string, name: string, group?: string) {
  return {
    id,
    name,
    ...(group === undefined ? {} : { group }),
    iconUrl: '',
    urlPrimary: 'http://192.168.1.10',
    urlBackup: '',
    statusMode: 'none' as const,
    containers: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('tag validation', () => {
  it('accepts a normal tag payload', () => {
    expect(tagInputSchema.safeParse(baseInput).success).toBe(true);
  });

  it('rejects non-http URLs', () => {
    const result = tagInputSchema.safeParse({
      ...baseInput,
      urlPrimary: 'javascript:alert(1)',
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields', () => {
    const result = tagInputSchema.safeParse({ ...baseInput, injected: true });
    expect(result.success).toBe(false);
  });

  it('allows an empty backup URL', () => {
    expect(tagInputSchema.safeParse({ ...baseInput, urlBackup: '' }).success).toBe(true);
  });

  it('allows local icon paths while rejecting protocol-relative icon URLs', () => {
    expect(
      tagInputSchema.safeParse({
        ...baseInput,
        iconUrl: '/api/public/icons/local/icon--12345678.png',
      }).success,
    ).toBe(true);
    expect(tagInputSchema.safeParse({ ...baseInput, iconUrl: '//example.com/icon.png' }).success).toBe(
      false,
    );
  });

  it('defaults the group to null for older clients', () => {
    const legacy = { ...baseInput } as Partial<TagInput>;
    delete legacy.groupId;
    expect(tagInputSchema.parse(legacy).groupId).toBeNull();
  });

  it('rejects an unknown legacy group field', () => {
    expect(tagInputSchema.safeParse({ ...baseInput, group: '家庭服务' }).success).toBe(false);
  });

  it('rejects a group id longer than 100 characters', () => {
    const result = tagInputSchema.safeParse({ ...baseInput, groupId: 'x'.repeat(101) });
    expect(result.success).toBe(false);
  });
});

describe('group validation', () => {
  it('accepts a normal group payload', () => {
    expect(groupInputSchema.safeParse({ name: ' 家庭服务 ' }).success).toBe(true);
  });

  it('rejects empty and overly long group names', () => {
    expect(groupInputSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(groupInputSchema.safeParse({ name: 'x'.repeat(61) }).success).toBe(false);
  });
});

describe('background setting validation', () => {
  it('accepts empty and http background URLs', () => {
    expect(backgroundUpdateSchema.safeParse({ backgroundUrl: '' }).success).toBe(true);
    expect(
      backgroundUpdateSchema.safeParse({ backgroundUrl: 'https://example.com/bg.jpg' }).success,
    ).toBe(true);
  });

  it('rejects non-http background URLs', () => {
    expect(
      backgroundUpdateSchema.safeParse({ backgroundUrl: 'javascript:alert(1)' }).success,
    ).toBe(false);
  });
});

describe('branding setting validation', () => {
  it('accepts empty, http(s) and local logo URLs', () => {
    expect(brandingUpdateSchema.safeParse({ panelTitle: '', logoUrl: '' }).success).toBe(true);
    expect(
      brandingUpdateSchema.safeParse({
        panelTitle: '  云面板  ',
        logoUrl: 'https://example.com/logo.png',
      }).success,
    ).toBe(true);
    expect(
      brandingUpdateSchema.safeParse({ panelTitle: '云面板', logoUrl: '/logo.png' }).success,
    ).toBe(true);
  });

  it('rejects unsafe or malformed logo URLs and long names', () => {
    expect(
      brandingUpdateSchema.safeParse({ panelTitle: '云面板', logoUrl: 'javascript:alert(1)' })
        .success,
    ).toBe(false);
    expect(
      brandingUpdateSchema.safeParse({ panelTitle: '云面板', logoUrl: '//example.com/logo.png' })
        .success,
    ).toBe(false);
    expect(
      brandingUpdateSchema.safeParse({ panelTitle: 'x'.repeat(81), logoUrl: '' }).success,
    ).toBe(false);
  });
});

describe('ConfigStore', () => {
  let directory: string;
  let store: ConfigStore;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-panel-test-'));
    store = new ConfigStore(path.join(directory, 'config.json'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('starts with an empty list, groups, primary line mode and a v2 file', () => {
    expect(store.getTabs()).toEqual([]);
    expect(store.getGroups()).toEqual([]);
    expect(store.getSettings()).toEqual({
      lineMode: 'primary',
      backgroundUrl: '',
      panelTitle: '',
      logoUrl: '',
      alertWebhookUrl: '',
      alertWebhookToken: '',
      alertWebhookHeaders: '',
      alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
    });
    expect(fs.existsSync(path.join(directory, 'config.json'))).toBe(true);
    const saved = JSON.parse(fs.readFileSync(path.join(directory, 'config.json'), 'utf8')) as {
      version: number;
    };
    expect(saved.version).toBe(2);
  });

  it('creates, updates, reorders and deletes tags and groups and persists the result', () => {
    const home = store.createGroup('  家庭服务  ');
    const network = store.createGroup('网络');
    expect(home.name).toBe('家庭服务');
    expect(network.id).not.toBe(home.id);

    const first = store.createTag({ ...baseInput, groupId: home.id });
    const second = store.createTag({
      ...baseInput,
      name: 'Router',
      groupId: home.id,
      urlBackup: '',
      statusMode: 'http',
      containers: ['ignored'],
    });

    expect(first.groupId).toBe(home.id);
    expect(first.containers).toEqual(['nas', 'nas-db']);
    expect(second.containers).toEqual([]);
    expect(second.urlBackup).toBe('');

    const updated = store.updateTag(first.id, {
      ...baseInput,
      name: 'NAS (updated)',
      groupId: network.id,
      statusMode: 'none',
      containers: ['nas'],
    });
    expect(updated.groupId).toBe(network.id);
    expect(updated.containers).toEqual([]);
    expect(updated.createdAt).toBe(first.createdAt);

    const reordered = store.reorderTags([second.id, first.id]);
    expect(reordered.map((tag) => tag.name)).toEqual(['Router', 'NAS (updated)']);

    const reorderedGroups = store.reorderGroups([network.id, home.id]);
    expect(reorderedGroups.map((group) => group.name)).toEqual(['网络', '家庭服务']);
    expect(store.updateGroup(home.id, '家庭').name).toBe('家庭');

    const third = store.createTag({ ...baseInput, name: 'Third', groupId: home.id });
    expect(store.deleteGroup(home.id)).toBe(true);
    expect(store.getTag(third.id)?.groupId).toBeNull();
    expect(store.deleteGroup(home.id)).toBe(false);

    expect(store.setLineMode('backup')).toEqual({
      lineMode: 'backup',
      backgroundUrl: '',
      panelTitle: '',
      logoUrl: '',
      alertWebhookUrl: '',
      alertWebhookToken: '',
      alertWebhookHeaders: '',
      alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
    });
    expect(store.setBackgroundUrl('https://example.com/bg.jpg')).toEqual({
      lineMode: 'backup',
      backgroundUrl: 'https://example.com/bg.jpg',
      panelTitle: '',
      logoUrl: '',
      alertWebhookUrl: '',
      alertWebhookToken: '',
      alertWebhookHeaders: '',
      alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
    });
    expect(store.setBranding('  TabQuay Lab  ', ' /logo.png ')).toEqual({
      lineMode: 'backup',
      backgroundUrl: 'https://example.com/bg.jpg',
      panelTitle: 'TabQuay Lab',
      logoUrl: '/logo.png',
      alertWebhookUrl: '',
      alertWebhookToken: '',
      alertWebhookHeaders: '',
      alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
    });
    expect(store.deleteTag(second.id)).toBe(true);
    expect(store.deleteTag(second.id)).toBe(false);

    const reloaded = new ConfigStore(path.join(directory, 'config.json'));
    expect(reloaded.getTabs().map((tag) => tag.name)).toEqual(['NAS (updated)', 'Third']);
    expect(reloaded.getGroups().map((group) => group.name)).toEqual(['网络']);
    expect(reloaded.getSettings().lineMode).toBe('backup');
    expect(reloaded.getSettings().backgroundUrl).toBe('https://example.com/bg.jpg');
    expect(reloaded.getSettings().panelTitle).toBe('TabQuay Lab');
    expect(reloaded.getSettings().logoUrl).toBe('/logo.png');
  });

  it('rejects duplicate group names and unknown group assignments', () => {
    const home = store.createGroup('家庭服务');
    expect(() => store.createGroup('家庭服务')).toThrow('分组名称已存在');
    expect(() => store.createGroup('网络')).not.toThrow();
    expect(() => store.createGroup('网络')).toThrow('分组名称已存在');
    expect(() =>
      store.createTag({ ...baseInput, groupId: '00000000-0000-0000-0000-000000000000' }),
    ).toThrow('分组不存在');
    expect(store.createTag({ ...baseInput, groupId: home.id }).groupId).toBe(home.id);
  });

  it('migrates v1 group names into ordered groups and rewrites the file', () => {
    const file = path.join(directory, 'legacy.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        settings: { lineMode: 'backup' },
        tabs: [
          legacyTag('t1', 'NAS', ' 家庭服务 '),
          legacyTag('t2', 'Router', '网络'),
          legacyTag('t3', 'Open'),
          legacyTag('t4', 'NAS 2', '家庭服务'),
        ],
      }),
      'utf8',
    );

    const migrated = new ConfigStore(file);
    const groups = migrated.getGroups();
    const tabs = migrated.getTabs();
    expect(groups.map((group) => group.name)).toEqual(['家庭服务', '网络']);
    expect(tabs.map((tag) => tag.groupId)).toEqual([
      groups[0]?.id,
      groups[1]?.id,
      null,
      groups[0]?.id,
    ]);
    expect('group' in tabs[0]!).toBe(false);

    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      version: number;
      groups: Array<{ name: string }>;
      tabs: Array<Record<string, unknown>>;
    };
    expect(saved.version).toBe(2);
    expect(saved.groups.map((group) => group.name)).toEqual(['家庭服务', '网络']);
    expect('group' in (saved.tabs[0] ?? {})).toBe(false);
    expect(migrated.getSettings().backgroundUrl).toBe('');
    expect(migrated.getSettings().panelTitle).toBe('');
    expect(migrated.getSettings().logoUrl).toBe('');
  });

  it('defaults missing background and branding fields in existing v2 configs', () => {
    const file = path.join(directory, 'v2-no-background.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        version: 2,
        settings: { lineMode: 'primary' },
        groups: [],
        tabs: [],
      }),
      'utf8',
    );
    const loaded = new ConfigStore(file);
    expect(loaded.getSettings()).toEqual({
      lineMode: 'primary',
      backgroundUrl: '',
      panelTitle: '',
      logoUrl: '',
      alertWebhookUrl: '',
      alertWebhookToken: '',
      alertWebhookHeaders: '',
      alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
    });
  });

  it('rejects reorder lists that do not match the current tags or groups', () => {
    const group = store.createGroup('家庭服务');
    store.createTag({ ...baseInput, groupId: group.id });
    expect(() => store.reorderTags(['unknown'])).toThrow();
    expect(() => store.reorderGroups(['unknown'])).toThrow();
    expect(() => store.reorderGroups([group.id, 'unknown'])).toThrow();
  });

  it('supports batch move, status changes and delete', () => {
    const group = store.createGroup('家庭服务');
    const first = store.createTag({ ...baseInput, name: 'One', statusMode: 'none' });
    const second = store.createTag({ ...baseInput, name: 'Two', statusMode: 'none' });

    const moved = store.batchUpdateTags([first.id, second.id], { groupId: group.id });
    expect(moved.every((tag) => tag.groupId === group.id)).toBe(true);

    const status = store.batchUpdateTags([first.id, second.id], { statusMode: 'http' });
    expect(status.every((tag) => tag.statusMode === 'http' && tag.containers.length === 0)).toBe(true);

    const removed = store.deleteTags([first.id, second.id]);
    expect(removed.map((tag) => tag.name).sort()).toEqual(['One', 'Two']);
    expect(store.getTabs()).toEqual([]);
    expect(() => store.batchUpdateTags(['missing'], { statusMode: 'http' })).toThrow();
  });

  it('can replace all data and validates group references', () => {
    const replacement = {
      version: 2 as const,
      settings: {
        lineMode: 'primary' as const,
        backgroundUrl: '',
        panelTitle: '',
        logoUrl: '',
        alertWebhookUrl: '',
        alertWebhookToken: '',
        alertWebhookHeaders: '',
        alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
      },
      groups: [{ id: 'restored-group', name: '恢复分组', openMode: 'iframe' as const }],
      tabs: [
        {
          id: 'restored-tag',
          name: '恢复标签',
          groupId: 'restored-group',
          iconUrl: '',
          urlPrimary: 'https://example.com',
          urlBackup: '',
          statusMode: 'none' as const,
          containers: [],
          openMode: 'inherit' as const,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    expect(store.replaceData(replacement).tabs[0]?.name).toBe('恢复标签');
    expect(() =>
      store.replaceData({
        ...replacement,
        tabs: [{ ...replacement.tabs[0]!, groupId: 'missing-group' }],
      }),
    ).toThrow('不存在的分组');
  });

  it('merges groups and tags while keeping current settings', () => {
    store.setLineMode('backup');
    store.createGroup('当前分组');
    const currentTag = store.createTag({ ...baseInput, name: 'Current' });
    const backupGroup = { id: 'g-merged', name: '合并分组', openMode: 'auto' as const };
    const backupTag = {
      id: 't-merged',
      name: '合并标签',
      groupId: backupGroup.id,
      iconUrl: '',
      urlPrimary: 'https://example.com',
      urlBackup: '',
      statusMode: 'none' as const,
      containers: [],
      openMode: 'new-window' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const merged = store.mergeData({
      version: 2,
      settings: {
        lineMode: 'primary',
        backgroundUrl: '',
        panelTitle: 'Backup',
        logoUrl: '',
        alertWebhookUrl: 'https://example.com/hook',
        alertWebhookToken: '',
        alertWebhookHeaders: '',
        alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
      },
      groups: [backupGroup],
      tabs: [backupTag],
    });
    expect(merged.settings.lineMode).toBe('backup');
    expect(merged.settings.panelTitle).toBe('');
    expect(merged.groups.some((group) => group.id === backupGroup.id)).toBe(true);
    expect(merged.tabs.some((tag) => tag.id === backupTag.id)).toBe(true);
    expect(merged.tabs.some((tag) => tag.id === currentTag.id)).toBe(true);
  });
});
