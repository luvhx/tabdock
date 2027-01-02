import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export interface SessionRecord {
  id: string;
  createdAt: number;
  lastSeenAt: number;
  userAgent: string;
  ip: string;
  authVersion: number;
}

export interface NewSessionInput {
  userAgent: string;
  ip: string;
  authVersion: number;
}

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const TOUCH_WRITE_INTERVAL_MS = 60_000;

function isRecord(value: unknown): value is SessionRecord {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<SessionRecord>;
  return (
    typeof record.id === 'string' &&
    typeof record.createdAt === 'number' &&
    typeof record.lastSeenAt === 'number' &&
    typeof record.userAgent === 'string' &&
    typeof record.ip === 'string' &&
    typeof record.authVersion === 'number'
  );
}

export class SessionStore {
  private sessions: SessionRecord[] = [];

  constructor(private readonly filePath: string) {
    this.load();
  }

  private load(): void {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (Array.isArray(parsed)) {
        const cutoff = Date.now() - RETENTION_MS;
        this.sessions = parsed
          .filter(isRecord)
          .filter((record) => record.lastSeenAt >= cutoff && record.createdAt >= cutoff);
      }
    } catch {
      this.sessions = [];
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tempFile = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tempFile, `${JSON.stringify(this.sessions)}\n`, { mode: 0o600 });
      fs.renameSync(tempFile, this.filePath);
    } catch (error) {
      console.warn(`[sessions] 保存会话记录失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private prune(now = Date.now()): boolean {
    const cutoff = now - RETENTION_MS;
    const before = this.sessions.length;
    this.sessions = this.sessions.filter(
      (record) => record.lastSeenAt >= cutoff && record.createdAt >= cutoff,
    );
    return this.sessions.length !== before;
  }

  create(input: NewSessionInput, now = Date.now()): string {
    const id = randomUUID();
    this.sessions.push({
      id,
      createdAt: now,
      lastSeenAt: now,
      userAgent: input.userAgent.slice(0, 500),
      ip: input.ip.slice(0, 200),
      authVersion: input.authVersion,
    });
    this.prune(now);
    this.save();
    return id;
  }

  has(id: string, authVersion: number): boolean {
    const record = this.sessions.find((item) => item.id === id);
    return Boolean(record && record.authVersion === authVersion);
  }

  touch(id: string, now = Date.now()): void {
    const record = this.sessions.find((item) => item.id === id);
    if (!record || now - record.lastSeenAt < TOUCH_WRITE_INTERVAL_MS) {
      return;
    }
    record.lastSeenAt = now;
    this.prune(now);
    this.save();
  }

  remove(id: string): boolean {
    const before = this.sessions.length;
    this.sessions = this.sessions.filter((record) => record.id !== id);
    const changed = this.sessions.length !== before;
    if (changed) {
      this.save();
    }
    return changed;
  }

  removeOthers(keepId: string): void {
    this.sessions = this.sessions.filter((record) => record.id === keepId);
    this.save();
  }

  setAuthVersion(id: string, authVersion: number): void {
    const record = this.sessions.find((item) => item.id === id);
    if (!record) {
      return;
    }
    record.authVersion = authVersion;
    this.save();
  }

  clear(): void {
    this.sessions = [];
    this.save();
  }

  list(): SessionRecord[] {
    return structuredClone([...this.sessions].sort((left, right) => right.lastSeenAt - left.lastSeenAt));
  }
}
