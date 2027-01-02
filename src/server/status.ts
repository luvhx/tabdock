import type { ConfigStore } from './store.js';
import type {
  OnePanelBase,
  OnePanelClient,
  OnePanelCurrent,
  OnePanelDisk,
} from './onepanel.js';
import type {
  AlertEvent,
  ContainerOptionsResponse,
  ContainerSourceSnapshot,
  DiskMetric,
  HostInfo,
  LineMode,
  OnePanelContainerOption,
  StatusResponse,
  SystemMetrics,
  SystemSnapshot,
  Tag,
  TagStatus,
  TagStatusState,
} from './types.js';
import type { StatusHistory } from './history.js';
import type { AlertLog } from './alertLog.js';
import type { TagHistory } from './tagHistory.js';
import { alertSettingsFrom, sendWebhook } from './webhook.js';

const HOST_REFRESH_MS = 60_000;
const HOST_RETRY_MS = 30_000;
const HTTP_TIMEOUT_MS = 7_000;
const PROBE_CONCURRENCY = 6;
const LOG_THROTTLE_MS = 5 * 60_000;

export interface ProbeSummary {
  state: TagStatusState;
  label: string;
  detail: string;
}

export type ProbeFunction = (url: string) => Promise<ProbeSummary>;

export interface StatusServiceIntervals {
  system: number;
  containers: number;
  http: number;
}

export interface StatusServiceOptions {
  client: OnePanelClient;
  store: ConfigStore;
  intervals: StatusServiceIntervals;
  probe?: ProbeFunction;
  history?: StatusHistory;
  alertLog?: AlertLog;
  tagHistory?: TagHistory;
}

interface ProbedTarget {
  id: string;
  url: string;
}

function asNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function resolveTagUrl(
  tag: Pick<Tag, 'urlPrimary' | 'urlBackup'>,
  lineMode: LineMode,
): string {
  if (lineMode === 'backup' && tag.urlBackup) {
    return tag.urlBackup;
  }
  return tag.urlPrimary;
}

export function classifyHttpStatus(status: number): ProbeSummary {
  if (status >= 500) {
    return { state: 'down', label: '服务异常', detail: `HTTP ${status}` };
  }
  if (status === 401 || status === 403) {
    return { state: 'up', label: '需登录', detail: `HTTP ${status}，服务可达` };
  }
  if (status >= 400) {
    return { state: 'warn', label: '响应异常', detail: `HTTP ${status}` };
  }
  if (status >= 200) {
    return { state: 'up', label: '可访问', detail: `HTTP ${status}` };
  }
  return { state: 'warn', label: '未知响应', detail: `HTTP ${status}` };
}

export function alertEventForTransition(
  previous: TagStatusState,
  current: TagStatusState,
): AlertEvent | null {
  if (previous === current) {
    return null;
  }
  if (current === 'down') {
    return 'tag_down';
  }
  if (current === 'warn') {
    return 'tag_warning';
  }
  if (current === 'up' && (previous === 'down' || previous === 'warn')) {
    return 'tag_recovered';
  }
  return null;
}

function describeErrorForProbe(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause instanceof Error && cause.message) {
    return `${error.message}（${cause.message}）`;
  }
  return error.message;
}

export async function probeHttpUrl(url: string): Promise<ProbeSummary> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'User-Agent': 'tabquay/2.0',
      },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });

    try {
      await response.body?.cancel();
    } catch {
      // The body may already be closed by the server; the status code is still useful.
    }

    return classifyHttpStatus(response.status);
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return { state: 'down', label: '连接超时', detail: '探测超时' };
    }
    return { state: 'down', label: '无法连接', detail: describeErrorForProbe(error).slice(0, 300) };
  }
}

export function describeContainerTag(
  containerNames: string[],
  containerStates: Map<string, string>,
  sourceOk: boolean,
  sourceError: string | null,
): ProbeSummary {
  if (!sourceOk) {
    return {
      state: 'unknown',
      label: '1Panel 不可用',
      detail: sourceError || '无法读取 1Panel 容器状态',
    };
  }

  if (containerNames.length === 0) {
    return {
      state: 'unknown',
      label: '未配置容器',
      detail: '请在管理页为这个标签选择容器',
    };
  }

  const found = containerNames
    .map((name) => ({ name, state: containerStates.get(name) }))
    .filter((item): item is { name: string; state: string } => item.state !== undefined);
  const missing = containerNames.filter((name) => !containerStates.has(name));

  if (found.length === 0) {
    return {
      state: 'unknown',
      label: '未找到容器',
      detail: `1Panel 中未找到：${missing.join('、')}`,
    };
  }

  const running = found.filter((item) => item.state === 'running').length;
  const missingText = missing.length ? `；未找到：${missing.join('、')}` : '';
  const countText = `${running}/${containerNames.length} 个容器运行中${missingText}`;

  if (missing.length > 0) {
    if (running === 0) {
      return { state: 'warn', label: '部分容器不可用', detail: countText };
    }
    return { state: 'warn', label: '部分运行', detail: countText };
  }

  if (running === found.length) {
    return { state: 'up', label: '运行中', detail: countText };
  }

  if (running > 0) {
    return { state: 'warn', label: '部分运行', detail: countText };
  }

  if (found.some((item) => ['paused', 'restarting', 'created', 'removing'].includes(item.state))) {
    return { state: 'warn', label: '容器未就绪', detail: countText };
  }

  if (found.every((item) => ['exited', 'dead'].includes(item.state))) {
    return { state: 'down', label: '已停止', detail: countText };
  }

  return { state: 'unknown', label: '状态未知', detail: countText };
}

function normalizeHost(base: OnePanelBase): HostInfo {
  const os =
    base.prettyDistro?.trim() ||
    [base.os, base.platformVersion].filter(Boolean).join(' ').trim() ||
    base.platform?.trim() ||
    '';

  return {
    hostname: base.hostname?.trim() || '',
    os,
    platform: base.platform?.trim() || '',
    kernelVersion: base.kernelVersion?.trim() || '',
    cpuModel: base.cpuModelName?.trim() || '',
    cpuCores: asNumber(base.cpuCores),
    cpuLogicalCores: asNumber(base.cpuLogicalCores),
  };
}

function normalizeDisks(disks: OnePanelDisk[] | undefined): DiskMetric[] {
  if (!Array.isArray(disks)) {
    return [];
  }

  return disks
    .map((disk): DiskMetric | null => {
      const total = asNumber(disk.total);
      if (!disk.path || total <= 0) {
        return null;
      }
      const used = asNumber(disk.used);
      const free = asNumber(disk.free);
      const usedPercent =
        disk.usedPercent === undefined ? (total > 0 ? (used / total) * 100 : 0) : asNumber(disk.usedPercent);

      return {
        path: disk.path,
        type: disk.type ?? '',
        device: disk.device ?? '',
        total,
        used,
        free,
        usedPercent: clampPercent(usedPercent),
      };
    })
    .filter((disk): disk is DiskMetric => disk !== null);
}

interface PreviousRaw {
  data: OnePanelCurrent;
  at: number;
}

export class StatusService {
  private system: SystemSnapshot;
  private containerSource: ContainerSourceSnapshot;
  private containers: OnePanelContainerOption[] = [];
  private httpStatuses = new Map<string, TagStatus>();
  private lastRaw: PreviousRaw | null = null;
  private host: HostInfo | null = null;
  private hostAt = 0;
  private lastBaseAttempt = 0;
  private timers: NodeJS.Timeout[] = [];
  private started = false;
  private stopped = false;
  private refreshingSystem = false;
  private refreshingContainers = false;
  private httpRunning = false;
  private httpQueued = false;
  private httpGeneration = 0;
  private lastLogs = new Map<string, { at: number; message: string }>();
  private alertStates = new Map<string, { state: TagStatusState; mode: Tag['statusMode'] }>();

  constructor(private readonly options: StatusServiceOptions) {
    const configured = options.client.configured;
    const notConfigured = configured ? null : '未配置 1Panel 数据源（ONEPANEL_BASE_URL / ONEPANEL_API_KEY）';

    this.system = {
      configured,
      ok: false,
      stale: false,
      error: notConfigured,
      updatedAt: null,
      host: null,
      metrics: null,
    };
    this.containerSource = {
      configured,
      ok: false,
      stale: false,
      error: notConfigured,
      updatedAt: null,
      total: 0,
      running: 0,
    };
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.stopped = false;

    void this.refreshSystem();
    void this.refreshContainers();
    this.scheduleHttpRefresh(false);

    const systemTimer = setInterval(() => void this.refreshSystem(), this.options.intervals.system);
    const containerTimer = setInterval(
      () => void this.refreshContainers(),
      this.options.intervals.containers,
    );
    const httpTimer = setInterval(() => this.scheduleHttpRefresh(false), this.options.intervals.http);

    systemTimer.unref();
    containerTimer.unref();
    httpTimer.unref();
    this.timers.push(systemTimer, containerTimer, httpTimer);
  }

  stop(): void {
    this.stopped = true;
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
    this.started = false;
  }

  handleConfigChanged(): void {
    this.scheduleHttpRefresh(true);
  }

  handleLineModeChanged(): void {
    this.scheduleHttpRefresh(true);
  }

  getStatus(): StatusResponse {
    const data = this.options.store.getData();
    const containerStates = new Map(this.containers.map((item) => [item.name, item.state]));
    const tags = data.tabs.map((tag) => this.buildTagStatus(tag, data.settings.lineMode, containerStates));

    return {
      lineMode: data.settings.lineMode,
      generatedAt: new Date().toISOString(),
      system: structuredClone(this.system),
      containers: structuredClone(this.containerSource),
      tags,
    };
  }

  async getContainerOptions(): Promise<ContainerOptionsResponse> {
    if (!this.options.client.configured) {
      return {
        ok: false,
        error: '未配置 1Panel 数据源（ONEPANEL_BASE_URL / ONEPANEL_API_KEY）',
        updatedAt: null,
        containers: [],
      };
    }

    try {
      const containers = await this.options.client.getContainers();
      return {
        ok: true,
        error: null,
        updatedAt: new Date().toISOString(),
        containers,
      };
    } catch (error) {
      return {
        ok: false,
        error: errorMessage(error),
        updatedAt: null,
        containers: [],
      };
    }
  }

  private buildTagStatus(
    tag: Tag,
    lineMode: LineMode,
    containerStates: Map<string, string>,
  ): TagStatus {
    if (tag.statusMode === 'none') {
      return {
        id: tag.id,
        mode: tag.statusMode,
        state: 'none',
        label: '未启用',
        detail: '',
        checkedAt: null,
        url: null,
      };
    }

    if (tag.statusMode === 'onepanel') {
      const summary = describeContainerTag(
        tag.containers,
        containerStates,
        this.containerSource.ok,
        this.containerSource.error,
      );
      return {
        id: tag.id,
        mode: tag.statusMode,
        ...summary,
        checkedAt: this.containerSource.ok ? this.containerSource.updatedAt : null,
        url: null,
      };
    }

    const url = resolveTagUrl(tag, lineMode);
    const result = this.httpStatuses.get(tag.id);
    if (!result) {
      return {
        id: tag.id,
        mode: tag.statusMode,
        state: 'unknown',
        label: '检测中',
        detail: '正在探测当前线路地址',
        checkedAt: null,
        url,
      };
    }

    return {
      ...result,
      id: tag.id,
      mode: tag.statusMode,
      url,
    };
  }

  private logThrottled(key: string, message: string): void {
    const now = Date.now();
    const previous = this.lastLogs.get(key);
    if (previous && previous.message === message && now - previous.at < LOG_THROTTLE_MS) {
      return;
    }
    this.lastLogs.set(key, { at: now, message });
    console.warn(`[status] ${message}`);
  }

  private async fetchBaseIfNeeded(now: number): Promise<void> {
    if (this.host && now - this.hostAt < HOST_REFRESH_MS) {
      return;
    }
    if (!this.host && now - this.lastBaseAttempt < HOST_RETRY_MS) {
      return;
    }
    this.lastBaseAttempt = now;

    try {
      const base = await this.options.client.getBase();
      this.host = normalizeHost(base);
      this.hostAt = now;
    } catch (error) {
      this.logThrottled('system-base', `1Panel 主机信息获取失败：${errorMessage(error)}`);
    }
  }

  private async refreshSystem(): Promise<void> {
    if (!this.options.client.configured) {
      this.system = {
        configured: false,
        ok: false,
        stale: false,
        error: '未配置 1Panel 数据源（ONEPANEL_BASE_URL / ONEPANEL_API_KEY）',
        updatedAt: null,
        host: null,
        metrics: null,
      };
      return;
    }
    if (this.refreshingSystem) {
      return;
    }

    this.refreshingSystem = true;
    try {
      const now = Date.now();
      const [currentResult] = await Promise.allSettled([
        this.options.client.getCurrent(),
        this.fetchBaseIfNeeded(now),
      ]);

      if (currentResult.status === 'rejected') {
        const message = errorMessage(currentResult.reason);
        this.system = {
          ...this.system,
          configured: true,
          ok: false,
          stale: Boolean(this.system.metrics),
          error: message,
        };
        this.logThrottled('system-current', `1Panel 主机指标获取失败：${message}`);
        return;
      }

      const current = currentResult.value;
      const metrics = this.normalizeMetrics(current, now);
      this.system = {
        configured: true,
        ok: true,
        stale: false,
        error: null,
        updatedAt: new Date(now).toISOString(),
        host: this.host,
        metrics,
      };
      this.options.history?.record(metrics, now);
      this.lastRaw = { data: current, at: now };
    } finally {
      this.refreshingSystem = false;
    }
  }

  private normalizeMetrics(current: OnePanelCurrent, now: number): SystemMetrics {
    const previous = this.lastRaw;
    const elapsed = previous ? (now - previous.at) / 1000 : 0;

    let netRxRate: number | null = null;
    let netTxRate: number | null = null;
    let ioReadRate: number | null = null;
    let ioWriteRate: number | null = null;

    if (previous && elapsed > 0) {
      const rxDelta = asNumber(current.netBytesRecv) - asNumber(previous.data.netBytesRecv);
      const txDelta = asNumber(current.netBytesSent) - asNumber(previous.data.netBytesSent);
      const readDelta = asNumber(current.ioReadBytes) - asNumber(previous.data.ioReadBytes);
      const writeDelta = asNumber(current.ioWriteBytes) - asNumber(previous.data.ioWriteBytes);
      netRxRate = rxDelta >= 0 ? rxDelta / elapsed : null;
      netTxRate = txDelta >= 0 ? txDelta / elapsed : null;
      ioReadRate = readDelta >= 0 ? readDelta / elapsed : null;
      ioWriteRate = writeDelta >= 0 ? writeDelta / elapsed : null;
    }

    const memoryTotal = asNumber(current.memoryTotal);
    const memoryUsed = asNumber(current.memoryUsed);
    const memoryAvailable = asNumber(current.memoryAvailable);
    const memoryUsedPercent =
      current.memoryUsedPercent !== undefined
        ? asNumber(current.memoryUsedPercent)
        : memoryTotal > 0
          ? (memoryUsed / memoryTotal) * 100
          : 0;
    const swapTotal = asNumber(current.swapMemoryTotal);
    const swapUsed = asNumber(current.swapMemoryUsed);
    const swapAvailable = asNumber(current.swapMemoryAvailable);
    const swapUsedPercent =
      current.swapMemoryUsedPercent !== undefined
        ? asNumber(current.swapMemoryUsedPercent)
        : swapTotal > 0
          ? (swapUsed / swapTotal) * 100
          : 0;

    return {
      cpuPercent: clampPercent(asNumber(current.cpuUsedPercent)),
      cpuTotal: asNumber(current.cpuTotal),
      load1: asNumber(current.load1),
      load5: asNumber(current.load5),
      load15: asNumber(current.load15),
      memoryTotal,
      memoryUsed,
      memoryAvailable,
      memoryUsedPercent: clampPercent(memoryUsedPercent),
      swapTotal,
      swapUsed,
      swapAvailable,
      swapUsedPercent: clampPercent(swapUsedPercent),
      disks: normalizeDisks(current.diskData),
      uptimeSeconds: asNumber(current.uptime),
      bootTime: current.timeSinceUptime?.trim() || null,
      netBytesSent: asNumber(current.netBytesSent),
      netBytesRecv: asNumber(current.netBytesRecv),
      netTxRate,
      netRxRate,
      ioReadBytes: asNumber(current.ioReadBytes),
      ioWriteBytes: asNumber(current.ioWriteBytes),
      ioReadRate,
      ioWriteRate,
      procs: asNumber(current.procs),
    };
  }

  private async refreshContainers(): Promise<void> {
    if (!this.options.client.configured) {
      this.containerSource = {
        configured: false,
        ok: false,
        stale: false,
        error: '未配置 1Panel 数据源（ONEPANEL_BASE_URL / ONEPANEL_API_KEY）',
        updatedAt: null,
        total: 0,
        running: 0,
      };
      this.containers = [];
      return;
    }
    if (this.refreshingContainers) {
      return;
    }

    this.refreshingContainers = true;
    try {
      const containers = await this.options.client.getContainers();
      this.containers = containers;
      this.containerSource = {
        configured: true,
        ok: true,
        stale: false,
        error: null,
        updatedAt: new Date().toISOString(),
        total: containers.length,
        running: containers.filter((item) => item.state === 'running').length,
      };
    } catch (error) {
      const message = errorMessage(error);
      this.containerSource = {
        ...this.containerSource,
        configured: true,
        ok: false,
        stale: Boolean(this.containerSource.updatedAt),
        error: message,
      };
      this.logThrottled('containers', `1Panel 容器状态获取失败：${message}`);
    } finally {
      this.evaluateAlerts();
      this.refreshingContainers = false;
    }
  }

  private scheduleHttpRefresh(clear: boolean): void {
    if (this.stopped) {
      return;
    }
    if (clear) {
      this.httpStatuses.clear();
      this.httpGeneration += 1;
    }
    if (this.httpRunning) {
      this.httpQueued = true;
      return;
    }
    void this.runHttpRefresh();
  }

  private async runHttpRefresh(): Promise<void> {
    this.httpRunning = true;
    try {
      do {
        this.httpQueued = false;
        this.httpGeneration += 1;
        const generation = this.httpGeneration;
        const data = this.options.store.getData();
        const targets: ProbedTarget[] = data.tabs
          .filter((tag) => tag.statusMode === 'http')
          .map((tag) => ({ id: tag.id, url: resolveTagUrl(tag, data.settings.lineMode) }))
          .filter((target) => Boolean(target.url));

        const entries = await this.probeTargets(targets);
        if (generation !== this.httpGeneration || this.stopped) {
          continue;
        }

        this.httpStatuses = new Map(entries);
        this.evaluateAlerts();
      } while (this.httpQueued && !this.stopped);
    } finally {
      this.httpRunning = false;
    }
  }

  private async probeTargets(targets: ProbedTarget[]): Promise<Array<[string, TagStatus]>> {
    const results: Array<[string, TagStatus]> = [];
    const probe = this.options.probe ?? probeHttpUrl;
    let nextIndex = 0;

    const worker = async (): Promise<void> => {
      while (nextIndex < targets.length) {
        const target = targets[nextIndex];
        nextIndex += 1;

        const checkedAt = new Date().toISOString();
        try {
          const summary = await probe(target.url);
          results.push([
            target.id,
            {
              id: target.id,
              mode: 'http',
              ...summary,
              checkedAt,
              url: target.url,
            },
          ]);
        } catch (error) {
          results.push([
            target.id,
            {
              id: target.id,
              mode: 'http',
              state: 'down',
              label: '探测失败',
              detail: errorMessage(error).slice(0, 300),
              checkedAt,
              url: target.url,
            },
          ]);
        }
      }
    };

    const workerCount = Math.min(PROBE_CONCURRENCY, targets.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return results;
  }

  private evaluateAlerts(): void {
    const data = this.options.store.getData();
    const webhookUrl = data.settings.alertWebhookUrl.trim();
    const statuses = this.getStatus().tags;
    this.options.tagHistory?.recordStatuses(statuses);
    const nextStates = new Map<string, { state: TagStatusState; mode: Tag['statusMode'] }>();

    for (const tagStatus of statuses) {
      const current = { state: tagStatus.state, mode: tagStatus.mode };
      nextStates.set(tagStatus.id, current);
      if (!webhookUrl) {
        continue;
      }
      const previous = this.alertStates.get(tagStatus.id);
      if (!previous || previous.mode !== current.mode) {
        continue;
      }
      const event = alertEventForTransition(previous.state, current.state);
      if (!event) {
        continue;
      }
      if (!data.settings.alertWebhookEvents.includes(event)) {
        continue;
      }
      const tag = data.tabs.find((item) => item.id === tagStatus.id);
      if (!tag) {
        continue;
      }
      const payload = {
        event,
        at: new Date().toISOString(),
        panelTitle: data.settings.panelTitle || 'TabQuay',
        tag: {
          id: tag.id,
          name: tag.name,
          statusMode: tagStatus.mode,
          state: tagStatus.state,
          label: tagStatus.label,
          detail: tagStatus.detail,
          url: tagStatus.url,
          checkedAt: tagStatus.checkedAt,
        },
      };
      void this.deliverAlert(event, data.settings, tag, tagStatus, payload);
    }

    this.alertStates = nextStates;
  }

  private async deliverAlert(
    event: AlertEvent,
    settings: Parameters<typeof alertSettingsFrom>[0],
    tag: Tag,
    tagStatus: TagStatus,
    payload: unknown,
  ): Promise<void> {
    const result = await sendWebhook(alertSettingsFrom(settings), payload);
    this.options.alertLog?.record({
      at: new Date().toISOString(),
      event,
      tagId: tag.id,
      tagName: tag.name,
      state: tagStatus.state,
      label: tagStatus.label,
      detail: tagStatus.detail,
      webhookUrl: settings.alertWebhookUrl,
      ok: result.ok,
      status: result.status,
      error: result.error,
    });
    if (!result.ok) {
      this.logThrottled(
        'webhook',
        result.error ?? '状态告警 Webhook 发送失败',
      );
    }
  }
}
