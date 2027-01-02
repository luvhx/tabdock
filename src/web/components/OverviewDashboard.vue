<template>
  <section class="overview" aria-labelledby="overview-title">
    <div class="overview-head">
      <div class="overview-head-main">
        <h2 id="overview-title" class="overview-title">系统总览</h2>
        <div v-if="hostInfoLine.length" class="host-info-line">
          <Server :size="16" aria-hidden="true" />
          <span v-for="(item, index) in hostInfoLine" :key="item" class="host-info-item">
            {{ item }}
            <span v-if="index < hostInfoLine.length - 1" class="host-separator" aria-hidden="true">·</span>
          </span>
        </div>
      </div>
      <div class="overview-head-side">
        <div class="source-chip" :class="sourceClass">
          <span class="source-chip-dot" aria-hidden="true"></span>
          <span>{{ sourceLabel }}</span>
        </div>
        <span v-if="system.updatedAt" class="updated-at">更新于 {{ formatTimestamp(system.updatedAt) }}</span>
      </div>
    </div>

    <div v-if="!system.configured" class="notice notice-info" role="status">
      <Server :size="18" aria-hidden="true" />
      <div>
        <strong>尚未配置 1Panel 数据源</strong>
        <span>系统状态暂时不可用，标签状态仍会按照各自配置探测。</span>
      </div>
    </div>
    <div v-else-if="system.error" class="notice notice-warning" role="status">
      <AlertTriangle :size="18" aria-hidden="true" />
      <div>
        <strong>{{ system.stale ? '1Panel 数据源暂时不可用，显示的是上次数据' : '1Panel 数据源不可用' }}</strong>
        <span>{{ system.error }}</span>
      </div>
    </div>
    <div v-if="containers.configured && !containers.ok" class="notice notice-warning" role="status">
      <AlertTriangle :size="18" aria-hidden="true" />
      <div>
        <strong>1Panel 容器状态不可用</strong>
        <span>{{ containers.error || '无法读取容器列表，依赖容器的标签状态会显示为未知。' }}</span>
      </div>
    </div>

    <div class="metric-grid">
      <article class="metric-card">
        <div class="metric-card-head">
          <span class="metric-icon"><Cpu :size="18" /></span>
          <span class="metric-label">CPU 使用率</span>
          <span class="metric-trend">{{ formatPercent(metrics?.cpuPercent) }}</span>
        </div>
        <div class="metric-value">{{ formatPercent(metrics?.cpuPercent) }}</div>
        <div class="progress" aria-hidden="true">
          <span :class="levelClass(metrics?.cpuPercent)" :style="{ width: `${clampPercent(metrics?.cpuPercent)}%` }"></span>
        </div>
        <div class="metric-foot">
          {{ cpuCoreLabel }}
          <span v-if="host?.cpuModel" class="metric-foot-separator" aria-hidden="true">·</span>
          <span v-if="host?.cpuModel" class="metric-model">{{ host.cpuModel }}</span>
        </div>
      </article>

      <article class="metric-card">
        <div class="metric-card-head">
          <span class="metric-icon"><MemoryStick :size="18" /></span>
          <span class="metric-label">内存</span>
          <span class="metric-trend">{{ formatPercent(metrics?.memoryUsedPercent) }}</span>
        </div>
        <div class="metric-value metric-value--compact">
          {{ formatBytes(metrics?.memoryUsed) }}
          <span class="metric-value-divider">/</span>
          {{ formatBytes(metrics?.memoryTotal) }}
        </div>
        <div class="progress" aria-hidden="true">
          <span :class="levelClass(metrics?.memoryUsedPercent)" :style="{ width: `${clampPercent(metrics?.memoryUsedPercent)}%` }"></span>
        </div>
        <div class="metric-foot">
          Swap {{ formatBytes(metrics?.swapUsed) }} / {{ formatBytes(metrics?.swapTotal) }}
        </div>
      </article>

      <article class="metric-card">
        <div class="metric-card-head">
          <span class="metric-icon"><Gauge :size="18" /></span>
          <span class="metric-label">系统负载</span>
          <span class="metric-trend">{{ formatNumber(metrics?.load1) }}</span>
        </div>
        <div class="metric-value">{{ formatNumber(metrics?.load1) }}</div>
        <div class="load-row">
          <span>1m <strong>{{ formatNumber(metrics?.load1) }}</strong></span>
          <span>5m <strong>{{ formatNumber(metrics?.load5) }}</strong></span>
          <span>15m <strong>{{ formatNumber(metrics?.load15) }}</strong></span>
        </div>
        <div class="metric-foot">{{ metrics?.procs ?? '—' }} 个进程</div>
      </article>

      <article class="metric-card">
        <div class="metric-card-head">
          <span class="metric-icon"><Clock3 :size="18" /></span>
          <span class="metric-label">运行时间</span>
        </div>
        <div class="metric-value metric-value--text">{{ formatUptime(metrics?.uptimeSeconds) }}</div>
        <div class="metric-foot">
          {{ metrics?.bootTime ? `启动于 ${metrics.bootTime}` : '启动时间未知' }}
        </div>
      </article>
    </div>

    <div class="overview-details-toggle-row">
      <button
        type="button"
        class="overview-details-toggle"
        :aria-expanded="detailsExpanded"
        aria-controls="overview-details"
        @click="detailsExpanded = !detailsExpanded"
      >
        <ChevronDown :size="17" :class="{ expanded: detailsExpanded }" aria-hidden="true" />
        {{ detailsExpanded ? '收起详细指标' : '展开详细指标' }}
        <span>网络、磁盘与状态历史</span>
      </button>
    </div>

    <div v-if="detailsExpanded" id="overview-details" class="overview-details">
      <div class="metric-grid">
      <article class="metric-card metric-card--wide">
        <div class="metric-card-head">
          <span class="metric-icon"><Network :size="18" /></span>
          <span class="metric-label">网络流量</span>
          <span v-if="containers.configured" class="metric-trend metric-trend--soft">
            容器 {{ containers.running }}/{{ containers.total }}
          </span>
        </div>
        <div class="network-grid">
          <div class="network-stat">
            <span class="network-direction network-direction--down"><ArrowDown :size="16" /> 下行</span>
            <strong>{{ formatRate(metrics?.netRxRate) }}</strong>
            <span>累计 {{ formatBytes(metrics?.netBytesRecv) }}</span>
          </div>
          <div class="network-stat">
            <span class="network-direction network-direction--up"><ArrowUp :size="16" /> 上行</span>
            <strong>{{ formatRate(metrics?.netTxRate) }}</strong>
            <span>累计 {{ formatBytes(metrics?.netBytesSent) }}</span>
          </div>
        </div>
        <div class="metric-foot metric-foot--spaced">
          磁盘 IO：读 {{ formatRate(metrics?.ioReadRate) }} · 写 {{ formatRate(metrics?.ioWriteRate) }}
        </div>
      </article>

      <article class="metric-card metric-card--wide">
        <div class="metric-card-head">
          <span class="metric-icon"><HardDrive :size="18" /></span>
          <span class="metric-label">磁盘使用</span>
          <span class="metric-trend metric-trend--soft">{{ metrics?.disks.length ?? 0 }} 个分区</span>
        </div>
        <div v-if="metrics?.disks.length" class="disk-list">
          <div v-for="disk in metrics.disks" :key="disk.path" class="disk-row">
            <div class="disk-row-head">
              <span class="disk-path" :title="disk.path">{{ disk.path }}</span>
              <span class="disk-usage">
                {{ formatBytes(disk.used) }} / {{ formatBytes(disk.total) }} · {{ formatPercent(disk.usedPercent) }}
              </span>
            </div>
            <div class="progress progress--sm" aria-hidden="true">
              <span :class="levelClass(disk.usedPercent)" :style="{ width: `${clampPercent(disk.usedPercent)}%` }"></span>
            </div>
          </div>
        </div>
        <div v-else class="metric-empty">暂无磁盘分区数据</div>
      </article>
      </div>

      <StatusHistoryPanel />
    </div>

    <section class="shortcut-section" aria-labelledby="shortcut-title">
      <div class="section-heading">
        <div>
          <h3 id="shortcut-title">标签快捷方式</h3>
        </div>
        <span class="section-count">{{ tabs.length }} 个标签</span>
      </div>

      <div v-if="tabs.length" class="shortcut-groups">
        <div
          v-for="group in shortcutGroups"
          :key="group.id ?? '__ungrouped__'"
          class="shortcut-group"
        >
          <div v-if="group.title" class="shortcut-group-head">
            <h4>{{ group.title }}</h4>
            <span>{{ group.tags.length }}</span>
          </div>
          <div class="shortcut-grid">
            <button
              v-for="tag in group.tags"
              :key="tag.id"
              type="button"
              class="shortcut-card"
              aria-haspopup="menu"
              @click="openShortcut(tag)"
              @contextmenu="onTagContextMenu($event, tag)"
              @pointerdown="onMenuPointerDown($event, tag)"
              @keydown="onTagKeydown($event, tag)"
              @dragstart.prevent
            >
              <TagIcon :src="tag.iconUrl" :name="tag.name" :size="38" />
              <span class="shortcut-copy">
                <span class="shortcut-title-row">
                  <span class="shortcut-name">{{ tag.name }}</span>
                  <StatusDot :status="statuses[tag.id]" />
                </span>
                <span class="shortcut-url">{{ urlHost(currentTagUrl(tag, lineMode)) }}</span>
              </span>
              <ChevronRight :size="17" class="shortcut-arrow" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div v-else class="empty-state">
        <div class="empty-icon"><Plus :size="22" /></div>
        <strong>还没有标签</strong>
        <p>添加一个标签，设置主/备线路地址和图标后，它会出现在侧边栏和这里。</p>
        <RouterLink class="btn btn-primary btn-sm" to="/admin">去添加标签</RouterLink>
      </div>
    </section>

    <TagContextMenu
      :open="Boolean(tagMenu)"
      :x="tagMenu?.x ?? 0"
      :y="tagMenu?.y ?? 0"
      :title="tagMenu?.tag.name ?? ''"
      :items="menuItems"
      @close="closeMenu"
      @select="handleMenuSelect"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Cpu,
  ExternalLink,
  Gauge,
  HardDrive,
  MemoryStick,
  Network,
  Pencil,
  PictureInPicture2,
  Plus,
  Server,
} from '@lucide/vue';
import type {
  ContainerSourceSnapshot,
  ContextMenuItem,
  Group,
  LineMode,
  SystemSnapshot,
  Tag,
  TagMenuAction,
  TagStatus,
} from '../types';
import { useTagMenu } from '../useTagMenu';
import {
  currentTagUrl,
  formatBytes,
  formatPercent,
  formatRate,
  formatTimestamp,
  formatUptime,
  groupTags,
  urlHost,
} from '../utils';
import StatusDot from './StatusDot.vue';
import StatusHistoryPanel from './StatusHistoryPanel.vue';
import TagContextMenu from './TagContextMenu.vue';
import TagIcon from './TagIcon.vue';

const props = defineProps<{
  tabs: Tag[];
  groups?: Group[];
  statuses: Record<string, TagStatus>;
  system: SystemSnapshot;
  containers: ContainerSourceSnapshot;
  lineMode: LineMode;
}>();

const emit = defineEmits<{
  (event: 'open-tab', id: string): void;
  (event: 'menu-action', action: TagMenuAction, tag: Tag): void;
}>();

const menuItems: ContextMenuItem[] = [
  { id: 'open', label: '打开', icon: ArrowUpRight },
  { id: 'float', label: '悬浮打开', icon: PictureInPicture2 },
  { id: 'new-window', label: '在新窗口打开', icon: ExternalLink },
  { id: 'copy-link', label: '复制链接', icon: Copy },
  { id: 'edit', label: '编辑标签', icon: Pencil, separatorBefore: true },
];

const {
  menu: tagMenu,
  closeMenu,
  onContextMenu: onTagContextMenu,
  onPointerDown: onMenuPointerDown,
  onKeydown: onTagKeydown,
  consumeClick: consumeMenuClick,
} = useTagMenu();

function openShortcut(tag: Tag): void {
  if (consumeMenuClick()) {
    return;
  }
  emit('open-tab', tag.id);
}

function handleMenuSelect(action: TagMenuAction): void {
  const selectedTag = tagMenu.value?.tag;
  closeMenu();
  if (selectedTag) {
    emit('menu-action', action, selectedTag);
  }
}

const metrics = computed(() => props.system.metrics);
const host = computed(() => props.system.host);
const detailsExpanded = ref(false);

function clampPercent(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

function levelClass(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value >= 90) {
    return 'is-danger';
  }
  if (value >= 75) {
    return 'is-warning';
  }
  return '';
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(2);
}

const sourceClass = computed(() => {
  if (!props.system.configured) {
    return 'is-offline';
  }
  if (props.system.ok) {
    return 'is-online';
  }
  return props.system.metrics ? 'is-stale' : 'is-offline';
});

const sourceLabel = computed(() => {
  if (!props.system.configured) {
    return '未配置 1Panel';
  }
  if (props.system.ok) {
    return '1Panel 实时';
  }
  if (!props.system.error && !props.system.metrics) {
    return '正在连接 1Panel';
  }
  return props.system.metrics ? '数据已过期' : '1Panel 不可用';
});

const cpuCoreLabel = computed(() => {
  const cores = metrics.value?.cpuTotal || host.value?.cpuLogicalCores;
  return cores ? `${cores} 个逻辑核心` : '核心数未知';
});

const hostInfoLine = computed(() => {
  const info = host.value;
  if (!info) {
    return [];
  }
  return [info.hostname, info.os, info.kernelVersion ? `内核 ${info.kernelVersion}` : ''].filter(Boolean);
});

const shortcutGroups = computed(() => groupTags(props.tabs, props.groups ?? []));
</script>
