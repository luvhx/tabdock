import fs from 'node:fs';
import path from 'node:path';
import type { AlertEvent } from './types.js';

export type AlertLogEvent = AlertEvent | 'test';

export interface AlertLogEntry {
  at: string;
  event: AlertLogEvent;
  tagId: string | null;
  tagName: string | null;
  state: string | null;
  label: string | null;
  detail: string | null;
  webhookUrl: string;
  ok: boolean;
  status: number | null;
  error: string | null;
}

const MAX_ENTRIES = 200;

function isEntry(value: unknown): value is AlertLogEntry {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as Partial<AlertLogEntry>;
  return typeof entry.at === 'string' && typeof entry.event === 'string' && typeof entry.ok === 'boolean';
}

export class AlertLog {
  private entries: AlertLogEntry[] = [];

  constructor(private readonly filePath?: string) {
    this.load();
  }

  private load(): void {
    if (!this.filePath) {
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (Array.isArray(parsed)) {
        this.entries = parsed.filter(isEntry).slice(-MAX_ENTRIES);
      }
    } catch {
      this.entries = [];
    }
  }

  private save(): void {
    if (!this.filePath) {
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tempFile = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tempFile, `${JSON.stringify(this.entries)}\n`, { mode: 0o600 });
      fs.renameSync(tempFile, this.filePath);
    } catch (error) {
      console.warn(`[alerts] 保存告警日志失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  record(entry: AlertLogEntry): void {
    this.entries = [...this.entries, entry].slice(-MAX_ENTRIES);
    this.save();
  }

  getEntries(): AlertLogEntry[] {
    return structuredClone(this.entries);
  }
}
