import fs from 'node:fs';
import path from 'node:path';
import type { SystemMetrics } from './types.js';

export interface HistorySample {
  at: number;
  cpuPercent: number;
  memoryUsedPercent: number;
  load1: number;
}

const HISTORY_RETENTION_MS = 24 * 60 * 60 * 1000;
const HISTORY_INTERVAL_MS = 60_000;
const HISTORY_MAX_SAMPLES = 1500;

function isSample(value: unknown): value is HistorySample {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const sample = value as Partial<HistorySample>;
  return (
    typeof sample.at === 'number' &&
    Number.isFinite(sample.at) &&
    typeof sample.cpuPercent === 'number' &&
    typeof sample.memoryUsedPercent === 'number' &&
    typeof sample.load1 === 'number'
  );
}

export class StatusHistory {
  private samples: HistorySample[] = [];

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
        const cutoff = Date.now() - HISTORY_RETENTION_MS;
        this.samples = parsed.filter(isSample).filter((sample) => sample.at >= cutoff).slice(-HISTORY_MAX_SAMPLES);
      }
    } catch {
      this.samples = [];
    }
  }

  private save(): void {
    if (!this.filePath) {
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tempFile = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tempFile, `${JSON.stringify(this.samples)}\n`, { mode: 0o600 });
      fs.renameSync(tempFile, this.filePath);
    } catch (error) {
      console.warn(`[history] 保存状态历史失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  record(metrics: Pick<SystemMetrics, 'cpuPercent' | 'memoryUsedPercent' | 'load1'>, now = Date.now()): void {
    const last = this.samples.at(-1);
    if (last && now - last.at < HISTORY_INTERVAL_MS) {
      return;
    }
    this.samples.push({
      at: now,
      cpuPercent: metrics.cpuPercent,
      memoryUsedPercent: metrics.memoryUsedPercent,
      load1: metrics.load1,
    });
    const cutoff = now - HISTORY_RETENTION_MS;
    this.samples = this.samples.filter((sample) => sample.at >= cutoff).slice(-HISTORY_MAX_SAMPLES);
    this.save();
  }

  getSamples(): HistorySample[] {
    return structuredClone(this.samples);
  }
}
