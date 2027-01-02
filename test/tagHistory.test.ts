import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TagHistory } from '../src/server/tagHistory.js';
import type { TagStatus } from '../src/server/types.js';

const status = (tagId: string, state: TagStatus['state'], at: number): TagStatus => ({
  id: tagId,
  mode: 'http',
  state,
  label: state,
  detail: '',
  checkedAt: new Date(at).toISOString(),
  url: 'https://example.com',
});

describe('TagHistory', () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tabquay-tag-history-test-'));
    file = path.join(directory, 'tag-history.json');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('records transitions and computes uptime and the last incident', () => {
    const history = new TagHistory(file);
    const base = Date.now() - 10 * 60_000;
    history.recordStatuses([status('tag-1', 'up', base)] as TagStatus[], base);
    history.recordStatuses([status('tag-1', 'down', base + 60_000)] as TagStatus[], base + 60_000);
    history.recordStatuses([status('tag-1', 'up', base + 120_000)] as TagStatus[], base + 120_000);
    const response = history.getTagHistory('tag-1', base + 180_000);
    expect(response.entries).toHaveLength(3);
    expect(response.summary.upMs).toBe(120_000);
    expect(response.summary.downMs).toBe(60_000);
    expect(response.summary.uptimePercent).toBeCloseTo(66.67, 1);
    expect(response.summary.lastIncident).toMatchObject({
      state: 'down',
      durationMs: 60_000,
      ongoing: false,
    });

    const reloaded = new TagHistory(file);
    expect(reloaded.getTagHistory('tag-1', base + 180_000).entries).toHaveLength(3);
  });

  it('does not append duplicate states', () => {
    const history = new TagHistory();
    const now = Date.now();
    history.recordStatuses([status('tag-1', 'up', now)], now);
    history.recordStatuses([status('tag-1', 'up', now + 1000)], now + 1000);
    expect(history.getTagHistory('tag-1', now + 2000).entries).toHaveLength(1);
  });
});
