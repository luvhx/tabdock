import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionStore } from '../src/server/sessions.js';

describe('SessionStore', () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tabquay-sessions-test-'));
    file = path.join(directory, 'sessions.json');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('creates, lists and revokes individual sessions', () => {
    const store = new SessionStore(file);
    const first = store.create({ userAgent: 'Chrome', ip: '127.0.0.1', authVersion: 1 }, 1000);
    const second = store.create({ userAgent: 'Firefox', ip: '127.0.0.1', authVersion: 1 }, 2000);
    expect(store.has(first, 1)).toBe(true);
    expect(store.list()).toHaveLength(2);
    expect(store.remove(first)).toBe(true);
    expect(store.has(first, 1)).toBe(false);
    expect(store.has(second, 1)).toBe(true);
    expect(store.remove('missing')).toBe(false);
  });

  it('keeps only the current session and can clear all sessions', () => {
    const store = new SessionStore(file);
    const first = store.create({ userAgent: 'Chrome', ip: '', authVersion: 1 }, 1000);
    store.create({ userAgent: 'Firefox', ip: '', authVersion: 1 }, 2000);
    store.removeOthers(first);
    expect(store.list().map((item) => item.id)).toEqual([first]);

    store.clear();
    expect(store.list()).toEqual([]);
  });

  it('validates the auth version and persists metadata', () => {
    const store = new SessionStore(file);
    const id = store.create(
      { userAgent: 'Chrome', ip: '127.0.0.1', authVersion: 1 },
      Date.now() - 1000,
    );
    expect(store.has(id, 2)).toBe(false);
    store.setAuthVersion(id, 2);
    expect(store.has(id, 2)).toBe(true);

    const reloaded = new SessionStore(file);
    expect(reloaded.list()).toHaveLength(1);
    expect(reloaded.list()[0]).toMatchObject({ id, userAgent: 'Chrome', authVersion: 2 });
  });
});
