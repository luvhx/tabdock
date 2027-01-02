import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthStore } from '../src/server/auth.js';

describe('AuthStore', () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tabquay-auth-test-'));
    file = path.join(directory, 'auth.json');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('initializes from the environment password and verifies it later', () => {
    const store = new AuthStore(file, 'initial-password');
    expect(store.verifyPassword('initial-password')).toBe(true);
    expect(store.verifyPassword('wrong-password')).toBe(false);
    expect(store.sessionVersion).toBe(1);

    const reloaded = new AuthStore(file, 'different-env-password');
    expect(reloaded.verifyPassword('initial-password')).toBe(true);
    expect(reloaded.verifyPassword('different-env-password')).toBe(false);
  });

  it('changes the password and invalidates older sessions', () => {
    const store = new AuthStore(file, 'initial-password');
    const version = store.setPassword('new-password');
    expect(version).toBe(2);
    expect(store.verifyPassword('initial-password')).toBe(false);
    expect(store.verifyPassword('new-password')).toBe(true);

    const reloaded = new AuthStore(file, 'initial-password');
    expect(reloaded.sessionVersion).toBe(2);
    expect(reloaded.verifyPassword('new-password')).toBe(true);
  });

  it('can invalidate all sessions without changing the password', () => {
    const store = new AuthStore(file, 'initial-password');
    const version = store.invalidateSessions();
    expect(version).toBe(2);
    expect(store.verifyPassword('initial-password')).toBe(true);
  });
});
