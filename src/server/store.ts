import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { panelDataSchema } from './schemas.js';
import type { LineMode, PanelData, Settings, Tag, TagInput } from './types.js';

const MAX_TAGS = 500;

function defaultData(): PanelData {
  return {
    version: 1,
    settings: { lineMode: 'primary' },
    tabs: [],
  };
}

function normalizedInput(input: TagInput): TagInput {
  return {
    name: input.name.trim(),
    group: input.group.trim(),
    iconUrl: input.iconUrl.trim(),
    urlPrimary: input.urlPrimary.trim(),
    urlBackup: input.urlBackup.trim(),
    statusMode: input.statusMode,
    containers:
      input.statusMode === 'onepanel'
        ? [...new Set(input.containers.map((name) => name.trim()).filter(Boolean))]
        : [],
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

    const result = panelDataSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error(
        `配置文件 ${this.filePath} 格式错误：${result.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
          .join('；')}`,
      );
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

  getTabs(): Tag[] {
    return structuredClone(this.data.tabs);
  }

  getSettings(): Settings {
    return structuredClone(this.data.settings);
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

  setLineMode(lineMode: LineMode): Settings {
    const next = structuredClone(this.data);
    next.settings.lineMode = lineMode;
    this.commit(next);
    return structuredClone(next.settings);
  }
}
