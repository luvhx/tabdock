import fs from 'node:fs';
import path from 'node:path';
import type { StatusMode, TagStatus, TagStatusState } from './types.js';

export interface TagHistoryEntry {
  tagId: string;
  at: number;
  mode: StatusMode;
  state: TagStatusState;
  label: string;
  detail: string;
}

export interface TagIncident {
  at: number;
  state: 'down' | 'warn';
  label: string;
  detail: string;
  durationMs: number;
  ongoing: boolean;
}

export interface TagHistorySummary {
  uptimePercent: number | null;
  observedMs: number;
  upMs: number;
  warnMs: number;
  downMs: number;
  unknownMs: number;
  lastIncident: TagIncident | null;
}

export interface TagHistoryResponse {
  tagId: string;
  generatedAt: string;
  entries: TagHistoryEntry[];
  summary: TagHistorySummary;
  retentionHours: number;
}

const RETENTION_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 5000;

function isEntry(value: unknown): value is TagHistoryEntry {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as Partial<TagHistoryEntry>;
  return (
    typeof entry.tagId === 'string' &&
    typeof entry.at === 'number' &&
    typeof entry.mode === 'string' &&
    typeof entry.state === 'string' &&
    typeof entry.label === 'string' &&
    typeof entry.detail === 'string'
  );
}

function isIncidentState(state: TagStatusState): state is 'down' | 'warn' {
  return state === 'down' || state === 'warn';
}

export class TagHistory {
  private entries: TagHistoryEntry[] = [];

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
        const cutoff = Date.now() - RETENTION_MS;
        this.entries = parsed.filter(isEntry).filter((entry) => entry.at >= cutoff).slice(-MAX_ENTRIES);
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
      console.warn(`[tag-history] 保存标签状态历史失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  recordStatuses(statuses: TagStatus[], now = Date.now()): void {
    let changed = false;
    for (const status of statuses) {
      if (status.mode === 'none' || status.state === 'none') {
        continue;
      }
      const last = this.lastEntry(status.id);
      if (last && last.state === status.state && last.mode === status.mode) {
        continue;
      }
      this.entries.push({
        tagId: status.id,
        at: now,
        mode: status.mode,
        state: status.state,
        label: status.label,
        detail: status.detail,
      });
      changed = true;
    }
    const cutoff = now - RETENTION_MS;
    const before = this.entries.length;
    this.entries = this.entries.filter((entry) => entry.at >= cutoff);
    if (changed || this.entries.length !== before) {
      this.save();
    }
  }

  getTagHistory(tagId: string, now = Date.now()): TagHistoryResponse {
    const windowStart = now - RETENTION_MS;
    const entries = this.entries
      .filter((entry) => entry.tagId === tagId && entry.at >= windowStart)
      .sort((left, right) => left.at - right.at);
    return {
      tagId,
      generatedAt: new Date(now).toISOString(),
      entries: structuredClone(entries),
      summary: this.summarize(entries, now),
      retentionHours: 24,
    };
  }

  private lastEntry(tagId: string): TagHistoryEntry | undefined {
    for (let index = this.entries.length - 1; index >= 0; index -= 1) {
      const entry = this.entries[index];
      if (entry?.tagId === tagId) {
        return entry;
      }
    }
    return undefined;
  }

  private summarize(entries: TagHistoryEntry[], now: number): TagHistorySummary {
    if (!entries.length) {
      return {
        uptimePercent: null,
        observedMs: 0,
        upMs: 0,
        warnMs: 0,
        downMs: 0,
        unknownMs: 0,
        lastIncident: null,
      };
    }

    let observedMs = 0;
    let upMs = 0;
    let warnMs = 0;
    let downMs = 0;
    let unknownMs = 0;
    let lastIncident: TagIncident | null = null;

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]!;
      const next = entries[index + 1];
      const end = Math.min(next?.at ?? now, now);
      const duration = Math.max(0, end - entry.at);
      if (!duration) {
        continue;
      }
      if (entry.state === 'up') {
        observedMs += duration;
        upMs += duration;
      } else if (entry.state === 'warn') {
        observedMs += duration;
        warnMs += duration;
      } else if (entry.state === 'down') {
        observedMs += duration;
        downMs += duration;
      } else {
        unknownMs += duration;
      }
      if (isIncidentState(entry.state)) {
        lastIncident = {
          at: entry.at,
          state: entry.state,
          label: entry.label,
          detail: entry.detail,
          durationMs: duration,
          ongoing: !next,
        };
      }
    }

    return {
      uptimePercent: observedMs > 0 ? (upMs / observedMs) * 100 : null,
      observedMs,
      upMs,
      warnMs,
      downMs,
      unknownMs,
      lastIncident,
    };
  }
}
