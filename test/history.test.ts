import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StatusHistory } from '../src/server/history.js';

describe('StatusHistory', () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tabquay-history-test-'));
    file = path.join(directory, 'status-history.json');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('records at most one sample per minute and persists it', () => {
    const history = new StatusHistory(file);
    const base = Date.now() - 5 * 60_000;
    history.record({ cpuPercent: 10, memoryUsedPercent: 20, load1: 0.5 }, base);
    history.record({ cpuPercent: 99, memoryUsedPercent: 99, load1: 9 }, base + 10_000);
    expect(history.getSamples()).toEqual([
      { at: base, cpuPercent: 10, memoryUsedPercent: 20, load1: 0.5 },
    ]);

    history.record({ cpuPercent: 12, memoryUsedPercent: 21, load1: 0.7 }, base + 61_000);
    expect(history.getSamples()).toHaveLength(2);

    const reloaded = new StatusHistory(file);
    expect(reloaded.getSamples()).toHaveLength(2);
    expect(reloaded.getSamples()[1]).toMatchObject({ cpuPercent: 12, memoryUsedPercent: 21 });
  });

  it('drops samples older than 24 hours', () => {
    const history = new StatusHistory();
    const now = 1_000_000_000;
    history.record({ cpuPercent: 1, memoryUsedPercent: 2, load1: 3 }, now - 25 * 60 * 60 * 1000);
    history.record({ cpuPercent: 4, memoryUsedPercent: 5, load1: 6 }, now);
    expect(history.getSamples()).toHaveLength(1);
    expect(history.getSamples()[0]?.cpuPercent).toBe(4);
  });
});
