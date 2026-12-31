import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tagInputSchema } from '../src/server/schemas.js';
import { ConfigStore } from '../src/server/store.js';
import type { TagInput } from '../src/server/types.js';

const baseInput: TagInput = {
  name: 'NAS',
  group: '家庭服务',
  iconUrl: 'https://example.com/icon.png',
  urlPrimary: 'http://192.168.1.10',
  urlBackup: 'https://nas.example.com',
  statusMode: 'onepanel',
  containers: ['nas', 'nas-db'],
};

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

  it('defaults the group to empty for older clients', () => {
    const legacy = { ...baseInput } as Partial<TagInput>;
    delete legacy.group;
    expect(tagInputSchema.parse(legacy).group).toBe('');
  });

  it('rejects a group name longer than 60 characters', () => {
    const result = tagInputSchema.safeParse({ ...baseInput, group: 'x'.repeat(61) });
    expect(result.success).toBe(false);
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

  it('starts with an empty list, primary line mode and no pre-existing file', () => {
    expect(store.getTabs()).toEqual([]);
    expect(store.getSettings()).toEqual({ lineMode: 'primary' });
    expect(fs.existsSync(path.join(directory, 'config.json'))).toBe(true);
  });

  it('creates, updates, reorders and deletes tags and persists the result', () => {
    const first = store.createTag({ ...baseInput, group: '  家庭服务  ' });
    const second = store.createTag({
      ...baseInput,
      name: 'Router',
      urlBackup: '',
      statusMode: 'http',
      containers: ['ignored'],
    });

    expect(first.id).not.toBe(second.id);
    expect(first.group).toBe('家庭服务');
    expect(first.containers).toEqual(['nas', 'nas-db']);
    expect(second.containers).toEqual([]);
    expect(second.urlBackup).toBe('');

    const updated = store.updateTag(first.id, {
      ...baseInput,
      name: 'NAS (updated)',
      statusMode: 'none',
      containers: ['nas'],
    });
    expect(updated.name).toBe('NAS (updated)');
    expect(updated.containers).toEqual([]);
    expect(updated.createdAt).toBe(first.createdAt);

    const reordered = store.reorderTags([second.id, first.id]);
    expect(reordered.map((tag) => tag.name)).toEqual(['Router', 'NAS (updated)']);

    expect(store.setLineMode('backup')).toEqual({ lineMode: 'backup' });
    expect(store.deleteTag(second.id)).toBe(true);
    expect(store.deleteTag(second.id)).toBe(false);

    const reloaded = new ConfigStore(path.join(directory, 'config.json'));
    expect(reloaded.getTabs().map((tag) => tag.name)).toEqual(['NAS (updated)']);
    expect(reloaded.getSettings().lineMode).toBe('backup');
  });

  it('loads legacy configs that do not have a group field', () => {
    store.createTag(baseInput);
    const file = path.join(directory, 'config.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      tabs: Array<Record<string, unknown>>;
    };
    delete data.tabs[0]?.group;
    fs.writeFileSync(file, JSON.stringify(data), 'utf8');

    const reloaded = new ConfigStore(file);
    expect(reloaded.getTabs()[0]?.group).toBe('');
  });

  it('rejects a reorder list that does not match the current tags', () => {
    store.createTag(baseInput);
    expect(() => store.reorderTags(['unknown'])).toThrow();
  });
});
