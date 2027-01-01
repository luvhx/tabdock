import { createHmac } from 'node:crypto';
import type { OnePanelContainerOption } from './types.js';

export interface OnePanelClientOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
}

export interface OnePanelDisk {
  path?: string;
  type?: string;
  device?: string;
  total?: number;
  free?: number;
  used?: number;
  usedPercent?: number;
}

export interface OnePanelCurrent {
  uptime?: number;
  timeSinceUptime?: string;
  procs?: number;
  load1?: number;
  load5?: number;
  load15?: number;
  cpuUsedPercent?: number;
  cpuTotal?: number;
  memoryTotal?: number;
  memoryUsed?: number;
  memoryAvailable?: number;
  memoryUsedPercent?: number;
  swapMemoryTotal?: number;
  swapMemoryUsed?: number;
  swapMemoryAvailable?: number;
  swapMemoryUsedPercent?: number;
  diskData?: OnePanelDisk[];
  netBytesSent?: number;
  netBytesRecv?: number;
  ioReadBytes?: number;
  ioWriteBytes?: number;
  shotTime?: string;
}

export interface OnePanelBase {
  hostname?: string;
  os?: string;
  platform?: string;
  platformVersion?: string;
  platformFamily?: string;
  prettyDistro?: string;
  kernelArch?: string;
  kernelVersion?: string;
  ipV4Addr?: string;
  cpuModelName?: string;
  cpuCores?: number;
  cpuLogicalCores?: number;
}

interface OnePanelEnvelope<T> {
  code?: number;
  message?: string;
  data?: T;
}

export class OnePanelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OnePanelError';
  }
}

export function buildOnePanelSignature(apiKey: string, timestamp: string): string {
  return createHmac('sha256', apiKey).update(`1panel:${timestamp}`).digest('hex');
}

function fetchErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause instanceof Error && cause.message) {
    return `${error.message}（${cause.message}）`;
  }
  return error.message;
}

export class OnePanelClient {
  private readonly apiBase: string;

  constructor(private readonly options: OnePanelClientOptions) {
    const base = options.baseUrl.replace(/\/+$/, '');
    this.apiBase = base.endsWith('/api/v2') ? base : `${base}/api/v2`;
  }

  get configured(): boolean {
    return Boolean(this.options.baseUrl && this.options.apiKey);
  }

  private async request<T>(path: string, method: 'GET' | 'POST' = 'GET'): Promise<T> {
    if (!this.configured) {
      throw new OnePanelError('未配置 1Panel 数据源（ONEPANEL_BASE_URL / ONEPANEL_API_KEY）');
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const token = buildOnePanelSignature(this.options.apiKey, timestamp);
    let response: Response;

    try {
      response = await fetch(`${this.apiBase}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          '1Panel-Timestamp': timestamp,
          '1Panel-Token': token,
          'User-Agent': 'tabquay/2.0',
        },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      throw new OnePanelError(`无法访问 1Panel：${fetchErrorMessage(error)}`);
    }

    const text = await response.text();
    let body: OnePanelEnvelope<T>;
    try {
      body = JSON.parse(text) as OnePanelEnvelope<T>;
    } catch {
      throw new OnePanelError(`1Panel 返回了无法解析的响应（HTTP ${response.status}）`);
    }

    if (!response.ok) {
      const message = body.message?.trim() || `HTTP ${response.status}`;
      throw new OnePanelError(`1Panel 请求失败：${message.slice(0, 300)}`);
    }
    if (typeof body.code === 'number' && body.code !== 200) {
      const message = body.message?.trim() || `code ${body.code}`;
      throw new OnePanelError(`1Panel API 返回错误：${message.slice(0, 300)}`);
    }

    return body.data as T;
  }

  async getCurrent(): Promise<OnePanelCurrent> {
    return this.request<OnePanelCurrent>('/dashboard/current/all/all');
  }

  async getBase(): Promise<OnePanelBase> {
    return this.request<OnePanelBase>('/dashboard/base/all/all');
  }

  async getContainers(): Promise<OnePanelContainerOption[]> {
    const data = await this.request<unknown>('/containers/list', 'POST');
    if (!Array.isArray(data)) {
      throw new OnePanelError('1Panel 返回了无法识别的容器列表');
    }

    return data
      .map((item): OnePanelContainerOption | null => {
        if (!item || typeof item !== 'object') {
          return null;
        }
        const record = item as Record<string, unknown>;
        if (typeof record.name !== 'string' || typeof record.state !== 'string') {
          return null;
        }
        return { name: record.name, state: record.state };
      })
      .filter((item): item is OnePanelContainerOption => item !== null);
  }
}
