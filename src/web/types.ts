import type { Component } from 'vue';

export type LineMode = 'primary' | 'backup';
export type StatusMode = 'none' | 'onepanel' | 'http';
export type TagStatusState = 'up' | 'warn' | 'down' | 'unknown' | 'none';
export type TagMenuAction = 'open' | 'float' | 'new-window' | 'copy-link' | 'edit' | 'delete';

export interface ContextMenuItem {
  id: TagMenuAction;
  label: string;
  icon?: Component;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
}

export interface Group {
  id: string;
  name: string;
}

export interface Tag {
  id: string;
  name: string;
  groupId: string | null;
  iconUrl: string;
  urlPrimary: string;
  urlBackup: string;
  statusMode: StatusMode;
  containers: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TagInput {
  name: string;
  groupId: string | null;
  iconUrl: string;
  urlPrimary: string;
  urlBackup: string;
  statusMode: StatusMode;
  containers: string[];
}

export interface Settings {
  lineMode: LineMode;
  backgroundUrl: string;
  panelTitle: string;
  logoUrl: string;
  alertWebhookUrl: string;
}

export interface BackgroundSettingResponse {
  backgroundUrl: string;
}

export interface BrandingResponse {
  panelTitle: string;
  logoUrl: string;
}

export type IconSource = 'iconify' | 'dashboard-icons' | 'local';

export interface IconSearchItem {
  id: string;
  name: string;
  url: string;
  previewUrl: string;
  collection: string;
  source: IconSource;
}

export interface IconSearchResponse {
  icons: IconSearchItem[];
  total: number;
}

export interface LocalIconResponse {
  iconUrl: string;
  name: string;
}

export interface LocalIconCandidate {
  index: number;
  label: string;
  type: string;
  sizes: string;
  previewUrl: string;
}

export interface LocalIconCandidatesResponse {
  token: string;
  candidates: LocalIconCandidate[];
}

export interface LocalIconCleanupResponse {
  removed: string[];
}

export interface FrameCheckResponse {
  tagId: string;
  url: string;
  blocked: boolean;
  reason: string;
}

export interface HostInfo {
  hostname: string;
  os: string;
  platform: string;
  kernelVersion: string;
  cpuModel: string;
  cpuCores: number;
  cpuLogicalCores: number;
}

export interface DiskMetric {
  path: string;
  type: string;
  device: string;
  total: number;
  used: number;
  free: number;
  usedPercent: number;
}

export interface SystemMetrics {
  cpuPercent: number;
  cpuTotal: number;
  load1: number;
  load5: number;
  load15: number;
  memoryTotal: number;
  memoryUsed: number;
  memoryAvailable: number;
  memoryUsedPercent: number;
  swapTotal: number;
  swapUsed: number;
  swapAvailable: number;
  swapUsedPercent: number;
  disks: DiskMetric[];
  uptimeSeconds: number;
  bootTime: string | null;
  netBytesSent: number;
  netBytesRecv: number;
  netTxRate: number | null;
  netRxRate: number | null;
  ioReadBytes: number;
  ioWriteBytes: number;
  ioReadRate: number | null;
  ioWriteRate: number | null;
  procs: number;
}

export interface SystemSnapshot {
  configured: boolean;
  ok: boolean;
  stale: boolean;
  error: string | null;
  updatedAt: string | null;
  host: HostInfo | null;
  metrics: SystemMetrics | null;
}

export interface ContainerSourceSnapshot {
  configured: boolean;
  ok: boolean;
  stale: boolean;
  error: string | null;
  updatedAt: string | null;
  total: number;
  running: number;
}

export interface TagStatus {
  id: string;
  mode: StatusMode;
  state: TagStatusState;
  label: string;
  detail: string;
  checkedAt: string | null;
  url: string | null;
}

export interface StatusResponse {
  lineMode: LineMode;
  generatedAt: string;
  system: SystemSnapshot;
  containers: ContainerSourceSnapshot;
  tags: TagStatus[];
}

export interface OnePanelContainerOption {
  name: string;
  state: string;
}

export interface AuthResponse {
  user: string;
  csrfToken: string;
}

export interface BootstrapResponse extends AuthResponse {
  panelTitle: string;
  logoUrl: string;
  settings: Settings;
  groups: Group[];
  tabs: Tag[];
}

export interface ContainerOptionsResponse {
  ok: boolean;
  error: string | null;
  updatedAt: string | null;
  containers: OnePanelContainerOption[];
}

export interface BackupBundle {
  format: 'tabquay-backup';
  version: 1;
  exportedAt: string;
  data: {
    version: 2;
    settings: Settings;
    groups: Group[];
    tabs: Tag[];
  };
  icons: Record<string, string>;
}

export interface StatusHistorySample {
  at: number;
  cpuPercent: number;
  memoryUsedPercent: number;
  load1: number;
}

export interface StatusHistoryResponse {
  samples: StatusHistorySample[];
  generatedAt: string;
  retentionHours: number;
  intervalSeconds: number;
}
