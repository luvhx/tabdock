import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

interface AuthFile {
  version: 1;
  salt: string;
  passwordHash: string;
  sessionVersion: number;
  updatedAt: string;
}

const KEY_LENGTH = 64;

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, KEY_LENGTH).toString('hex');
}

function constantTimeHexEqual(left: string, right: string): boolean {
  try {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
  } catch {
    return false;
  }
}

export class AuthStore {
  private data: AuthFile;

  constructor(
    private readonly filePath: string,
    initialPassword: string,
  ) {
    this.data = this.load(initialPassword);
  }

  private load(initialPassword: string): AuthFile {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (!fs.existsSync(this.filePath)) {
      const initial = this.build(1, initialPassword);
      this.write(initial);
      return initial;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`无法解析登录凭据文件 ${this.filePath}：${reason}`);
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as { version?: unknown }).version !== 1 ||
      typeof (parsed as { salt?: unknown }).salt !== 'string' ||
      typeof (parsed as { passwordHash?: unknown }).passwordHash !== 'string' ||
      typeof (parsed as { sessionVersion?: unknown }).sessionVersion !== 'number' ||
      !Number.isFinite((parsed as { sessionVersion?: number }).sessionVersion) ||
      typeof (parsed as { updatedAt?: unknown }).updatedAt !== 'string'
    ) {
      throw new Error(`登录凭据文件 ${this.filePath} 格式错误`);
    }

    return parsed as AuthFile;
  }

  private build(sessionVersion: number, password: string): AuthFile {
    const salt = randomBytes(16).toString('hex');
    return {
      version: 1,
      salt,
      passwordHash: hashPassword(password, salt),
      sessionVersion,
      updatedAt: new Date().toISOString(),
    };
  }

  private write(data: AuthFile): void {
    const tempFile = `${this.filePath}.${process.pid}.tmp`;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(tempFile, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tempFile, this.filePath);
  }

  get sessionVersion(): number {
    return this.data.sessionVersion;
  }

  verifyPassword(password: string): boolean {
    const expected = this.data.passwordHash;
    const actual = hashPassword(password, this.data.salt);
    return constantTimeHexEqual(expected, actual);
  }

  setPassword(password: string): number {
    this.data = this.build(this.data.sessionVersion + 1, password);
    this.write(this.data);
    return this.data.sessionVersion;
  }

  invalidateSessions(): number {
    this.data.sessionVersion += 1;
    this.data.updatedAt = new Date().toISOString();
    this.write(this.data);
    return this.data.sessionVersion;
  }
}
