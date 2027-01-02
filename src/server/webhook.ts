import type { Settings } from './types.js';

const MAX_HEADER_LINES = 40;
const MAX_HEADER_VALUE = 2000;
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);

export interface WebhookSettings {
  alertWebhookUrl: string;
  alertWebhookToken: string;
  alertWebhookHeaders: string;
}

export interface WebhookResult {
  ok: boolean;
  status: number | null;
  error: string | null;
}

export function parseWebhookHeaders(raw: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!raw.trim()) {
    return headers;
  }
  const lines = raw.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'));
  if (lines.length > MAX_HEADER_LINES) {
    throw new Error(`自定义请求头不能超过 ${MAX_HEADER_LINES} 行`);
  }
  for (const line of lines) {
    const separator = line.indexOf(':');
    if (separator <= 0) {
      throw new Error('自定义请求头格式应为“名称: 值”');
    }
    const name = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (!/^[A-Za-z0-9-]+$/.test(name)) {
      throw new Error(`请求头名称无效：${name}`);
    }
    if (BLOCKED_HEADERS.has(name.toLowerCase())) {
      throw new Error(`不允许设置请求头：${name}`);
    }
    if (value.length > MAX_HEADER_VALUE) {
      throw new Error(`请求头 ${name} 的值过长`);
    }
    headers[name] = value;
  }
  return headers;
}

export function buildWebhookHeaders(settings: WebhookSettings): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'TabQuay/2.0',
    ...parseWebhookHeaders(settings.alertWebhookHeaders),
  };
  const token = settings.alertWebhookToken.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function sendWebhook(
  settings: WebhookSettings,
  payload: unknown,
  timeoutMs = 8000,
): Promise<WebhookResult> {
  const url = settings.alertWebhookUrl.trim();
  if (!url) {
    return { ok: false, status: null, error: '未配置 Webhook URL' };
  }
  let headers: Record<string, string>;
  try {
    headers = buildWebhookHeaders(settings);
  } catch (error) {
    return {
      ok: false,
      status: null,
      error: error instanceof Error ? error.message : '自定义请求头无效',
    };
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, error: `Webhook 返回 HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, error: null };
  } catch (error) {
    return {
      ok: false,
      status: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function alertSettingsFrom(settings: Settings): WebhookSettings {
  return {
    alertWebhookUrl: settings.alertWebhookUrl,
    alertWebhookToken: settings.alertWebhookToken,
    alertWebhookHeaders: settings.alertWebhookHeaders,
  };
}
