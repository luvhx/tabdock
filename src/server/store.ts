import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { legacyPanelDataSchema, panelDataSchema } from './schemas.js';
import type {
  AlertEvent,
  Group,
  LineMode,
  OpenMode,
  PanelData,
  Settings,
  Tag,
  TagInput,
} from './types.js';

const MAX_TAGS = 500;
const MAX_GROUPS = 200;

type LegacyPanelData = z.infer<typeof legacyPanelDataSchema>;

function migrationData(data: LegacyPanelData): PanelData {
  const groups: Group[] = [];
  const groupIds = new Map<string, string>();

  const tabs = data.tabs.map((tag) => {
    const groupName = tag.group.trim();
    let groupId: string | null = null;
    if (groupName) {
      groupId = groupIds.get(groupName) ?? null;
      if (!groupId) {
        groupId = randomUUID();
        groupIds.set(groupName, groupId);
        groups.push({ id: groupId, name: groupName, openMode: 'iframe' });
      }
    }
    const { group: _legacyGroup, ...rest } = tag;
    return { ...rest, groupId };
  });

  return { version: 2, settings: data.settings, groups, tabs };
}

function invalidConfigMessage(
  filePath: string,
  issues: Array<{ path: PropertyKey[]; message: string }>,
): string {
  return `配置文件 ${filePath} 格式错误：${issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
    .join('；')}`;
}

function defaultData(): PanelData {
  return {
    version: 2,
    settings: {
      lineMode: 'primary',
      backgroundUrl: '',
      panelTitle: '',
      logoUrl: '',
      alertWebhookUrl: '',
      alertWebhookToken: '',
      alertWebhookHeaders: '',
      alertWebhookEvents: ['tag_down', 'tag_warning', 'tag_recovered'],
    },
    groups: [],
    tabs: [],
  };
}

function normalizedInput(input: TagInput): TagInput {
  return {
    name: input.name.trim(),
    groupId: input.groupId?.trim() || null,
    iconUrl: input.iconUrl.trim(),
    urlPrimary: input.urlPrimary.trim(),
    urlBackup: input.urlBackup.trim(),
    statusMode: input.statusMode,
    containers:
      input.statusMode === 'onepanel'
        ? [...new Set(input.containers.map((name) => name.trim()).filter(Boolean))]
        : [],
    openMode: input.openMode ?? 'inherit',
  };
}

export class ConfigStore {
  private data: PanelData;

  constructor(private readonly filePath: string) {
    this.data = this.load();
  }

  private load(): PanelData {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });

    if (!fs.existsSync(this.filePath)) {
      const data = defaultData();
      this.write(data);
      return data;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`无法解析配置文件 ${this.filePath}：${reason}`);
    }

    const version =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as { version?: unknown }).version
        : undefined;

    if (version === 1) {
      const legacyResult = legacyPanelDataSchema.safeParse(parsed);
      if (!legacyResult.success) {
        throw new Error(invalidConfigMessage(this.filePath, legacyResult.error.issues));
      }
      const migrated = migrationData(legacyResult.data);
      this.write(migrated);
      return migrated;
    }

    const result = panelDataSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error(invalidConfigMessage(this.filePath, result.error.issues));
    }

    return result.data as PanelData;
  }

  private write(data: PanelData): void {
    const dir = path.dirname(this.filePath);
    const tempFile = `${this.filePath}.${process.pid}.tmp`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tempFile, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tempFile, this.filePath);
  }

  private commit(next: PanelData): void {
    this.write(next);
    this.data = next;
  }

  getData(): PanelData {
    return structuredClone(this.data);
  }

  replaceData(data: PanelData): PanelData {
    const groupIds = new Set(data.groups.map((group) => group.id));
    for (const tag of data.tabs) {
      if (tag.groupId && !groupIds.has(tag.groupId)) {
        throw new Error(`标签 ${tag.name} 引用了不存在的分组`);
      }
    }
    this.commit(structuredClone(data));
    return this.getData();
  }

  mergeData(data: PanelData): PanelData {
    const next = structuredClone(this.data);
    for (const group of data.groups) {
      const index = next.groups.findIndex((item) => item.id === group.id);
      if (index >= 0) {
        next.groups[index] = structuredClone(group);
      } else {
        next.groups.push(structuredClone(group));
      }
    }
    for (const tag of data.tabs) {
      const index = next.tabs.findIndex((item) => item.id === tag.id);
      if (index >= 0) {
        next.tabs[index] = structuredClone(tag);
      } else {
        next.tabs.push(structuredClone(tag));
      }
    }
    if (next.tabs.length > MAX_TAGS) {
      throw new Error(`合并后标签数量超过上限（${MAX_TAGS}）`);
    }
    if (next.groups.length > MAX_GROUPS) {
      throw new Error(`合并后分组数量超过上限（${MAX_GROUPS}）`);
    }
    const groupIds = new Set(next.groups.map((group) => group.id));
    for (const tag of next.tabs) {
      if (tag.groupId && !groupIds.has(tag.groupId)) {
        throw new Error(`标签 ${tag.name} 引用了不存在的分组`);
      }
    }
    this.commit(next);
    return this.getData();
  }

  getTabs(): Tag[] {
    return structuredClone(this.data.tabs);
  }

  getSettings(): Settings {
    return structuredClone(this.data.settings);
  }

  getGroups(): Group[] {
    return structuredClone(this.data.groups);
  }

  getGroup(id: string): Group | undefined {
    const group = this.data.groups.find((item) => item.id === id);
    return group ? structuredClone(group) : undefined;
  }

  getTag(id: string): Tag | undefined {
    const tag = this.data.tabs.find((item) => item.id === id);
    return tag ? structuredClone(tag) : undefined;
  }

  createTag(input: TagInput): Tag {
    if (this.data.tabs.length >= MAX_TAGS) {
      throw new Error(`标签数量已达到上限（${MAX_TAGS}）`);
    }

    const now = new Date().toISOString();
    const normalized = normalizedInput(input);
    this.assertGroupExists(normalized.groupId);
    const tag: Tag = {
      id: randomUUID(),
      ...normalized,
      createdAt: now,
      updatedAt: now,
    };
    const next = structuredClone(this.data);
    next.tabs.push(tag);
    this.commit(next);
    return structuredClone(tag);
  }

  updateTag(id: string, input: TagInput): Tag {
    const index = this.data.tabs.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('标签不存在');
    }

    const normalized = normalizedInput(input);
    this.assertGroupExists(normalized.groupId);
    const current = this.data.tabs[index];
    const tag: Tag = {
      id: current.id,
      ...normalized,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };
    const next = structuredClone(this.data);
    next.tabs[index] = tag;
    this.commit(next);
    return structuredClone(tag);
  }

  deleteTag(id: string): boolean {
    const index = this.data.tabs.findIndex((item) => item.id === id);
    if (index === -1) {
      return false;
    }
    const next = structuredClone(this.data);
    next.tabs.splice(index, 1);
    this.commit(next);
    return true;
  }

  deleteTags(ids: string[]): Tag[] {
    const unique = new Set(ids);
    const next = structuredClone(this.data);
    const removed: Tag[] = [];
    for (const id of unique) {
      const index = next.tabs.findIndex((tag) => tag.id === id);
      if (index === -1) {
        throw new Error('批量删除中存在未知标签');
      }
      removed.push(next.tabs[index]!);
      next.tabs.splice(index, 1);
    }
    this.commit(next);
    return structuredClone(removed);
  }

  batchUpdateTags(
    ids: string[],
    update: { groupId?: string | null; statusMode?: 'none' | 'http' },
  ): Tag[] {
    const unique = new Set(ids);
    const next = structuredClone(this.data);
    if (update.groupId !== undefined) {
      this.assertGroupExists(update.groupId);
    }
    const now = new Date().toISOString();
    for (const id of unique) {
      const tag = next.tabs.find((item) => item.id === id);
      if (!tag) {
        throw new Error('批量操作中存在未知标签');
      }
      if (update.groupId !== undefined) {
        tag.groupId = update.groupId;
      }
      if (update.statusMode !== undefined) {
        tag.statusMode = update.statusMode;
        tag.containers = [];
      }
      tag.updatedAt = now;
    }
    this.commit(next);
    return structuredClone(next.tabs);
  }

  reorderTags(ids: string[]): Tag[] {
    const current = this.data.tabs;
    if (ids.length !== current.length) {
      throw new Error('排序列表与标签数量不一致');
    }
    if (new Set(ids).size !== ids.length) {
      throw new Error('排序列表中存在重复标签');
    }

    const byId = new Map(current.map((tag) => [tag.id, tag]));
    const reordered = ids.map((id) => byId.get(id));
    if (reordered.some((tag) => !tag)) {
      throw new Error('排序列表中存在未知标签');
    }

    const next = structuredClone(this.data);
    next.tabs = reordered as Tag[];
    this.commit(next);
    return structuredClone(next.tabs);
  }

  createGroup(name: string, openMode: OpenMode = 'iframe'): Group {
    if (this.data.groups.length >= MAX_GROUPS) {
      throw new Error(`分组数量已达到上限（${MAX_GROUPS}）`);
    }
    const normalized = name.trim();
    if (!normalized) {
      throw new Error('请输入分组名称');
    }
    if (normalized.length > 60) {
      throw new Error('分组名不能超过 60 个字符');
    }
    if (this.hasGroupName(normalized)) {
      throw new Error('分组名称已存在');
    }

    const group: Group = { id: randomUUID(), name: normalized, openMode };
    const next = structuredClone(this.data);
    next.groups.push(group);
    this.commit(next);
    return structuredClone(group);
  }

  updateGroup(id: string, name: string, openMode?: OpenMode): Group {
    const index = this.data.groups.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('分组不存在');
    }
    const normalized = name.trim();
    if (!normalized) {
      throw new Error('请输入分组名称');
    }
    if (normalized.length > 60) {
      throw new Error('分组名不能超过 60 个字符');
    }
    if (this.hasGroupName(normalized, id)) {
      throw new Error('分组名称已存在');
    }

    const next = structuredClone(this.data);
    const group = next.groups[index];
    if (!group) {
      throw new Error('分组不存在');
    }
    group.name = normalized;
    if (openMode) {
      group.openMode = openMode;
    }
    this.commit(next);
    return structuredClone(group);
  }

  deleteGroup(id: string): boolean {
    const index = this.data.groups.findIndex((item) => item.id === id);
    if (index === -1) {
      return false;
    }
    const next = structuredClone(this.data);
    next.groups.splice(index, 1);
    for (const tag of next.tabs) {
      if (tag.groupId === id) {
        tag.groupId = null;
      }
    }
    this.commit(next);
    return true;
  }

  reorderGroups(ids: string[]): Group[] {
    const current = this.data.groups;
    if (ids.length !== current.length) {
      throw new Error('排序列表与分组数量不一致');
    }
    if (new Set(ids).size !== ids.length) {
      throw new Error('排序列表中存在重复分组');
    }
    const byId = new Map(current.map((group) => [group.id, group]));
    const reordered = ids.map((id) => byId.get(id));
    if (reordered.some((group) => !group)) {
      throw new Error('排序列表中存在未知分组');
    }

    const next = structuredClone(this.data);
    next.groups = reordered as Group[];
    this.commit(next);
    return structuredClone(next.groups);
  }

  setLineMode(lineMode: LineMode): Settings {
    const next = structuredClone(this.data);
    next.settings.lineMode = lineMode;
    this.commit(next);
    return structuredClone(next.settings);
  }

  setBackgroundUrl(backgroundUrl: string): Settings {
    const next = structuredClone(this.data);
    next.settings.backgroundUrl = backgroundUrl.trim();
    this.commit(next);
    return structuredClone(next.settings);
  }

  setBranding(panelTitle: string, logoUrl: string): Settings {
    const next = structuredClone(this.data);
    next.settings.panelTitle = panelTitle.trim();
    next.settings.logoUrl = logoUrl.trim();
    this.commit(next);
    return structuredClone(next.settings);
  }

  setAlertWebhook(
    alertWebhookUrl: string,
    alertWebhookToken = '',
    alertWebhookHeaders = '',
    alertWebhookEvents: AlertEvent[] = ['tag_down', 'tag_warning', 'tag_recovered'],
  ): Settings {
    const next = structuredClone(this.data);
    next.settings.alertWebhookUrl = alertWebhookUrl.trim();
    next.settings.alertWebhookToken = alertWebhookToken.trim();
    next.settings.alertWebhookHeaders = alertWebhookHeaders.trim();
    next.settings.alertWebhookEvents = [...alertWebhookEvents];
    this.commit(next);
    return structuredClone(next.settings);
  }

  private assertGroupExists(groupId: string | null): void {
    if (groupId && !this.data.groups.some((group) => group.id === groupId)) {
      throw new Error('分组不存在');
    }
  }

  private hasGroupName(name: string, excludeId?: string): boolean {
    const normalized = name.toLocaleLowerCase();
    return this.data.groups.some(
      (group) => group.id !== excludeId && group.name.toLocaleLowerCase() === normalized,
    );
  }
}
