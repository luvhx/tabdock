<template>
  <div v-if="!bootstrap && !bootstrapError" class="page-loading page-loading--full">
    <Loader2 :size="30" class="spin" />
    <span>正在打开 TabQuay…</span>
  </div>

  <div v-else-if="bootstrapError && !bootstrap" class="page-error page-error--full">
    <AlertTriangle :size="28" />
    <strong>面板加载失败</strong>
    <span>{{ bootstrapError }}</span>
    <button type="button" class="btn btn-primary btn-sm" @click="initialize">
      <RefreshCw :size="15" />
      重试
    </button>
  </div>

  <div v-else class="display-shell" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
    <Sidebar
      :panel-title="panelTitle"
      :tabs="tabs"
      :groups="groups"
      :statuses="statusMap"
      :active-tab-id="selectedTab?.id ?? null"
      :user="user"
      :mobile-open="mobileOpen"
      :collapsed="sidebarCollapsed"
      @select="selectTab"
      @close="mobileOpen = false"
      @logout="logout"
    />
    <div v-if="mobileOpen" class="sidebar-backdrop" aria-hidden="true" @click="mobileOpen = false"></div>

    <div class="display-main">
      <header class="topbar">
        <button
          type="button"
          class="icon-button mobile-only"
          aria-label="打开侧边栏"
          title="打开侧边栏"
          @click="mobileOpen = true"
        >
          <Menu :size="20" />
        </button>
        <button
          type="button"
          class="icon-button collapse-toggle"
          :title="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
          :aria-label="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
          :aria-expanded="!sidebarCollapsed"
          @click="toggleSidebar"
        >
          <PanelLeftOpen v-if="sidebarCollapsed" :size="19" />
          <PanelLeftClose v-else :size="19" />
        </button>

        <div v-if="selectedTab" class="topbar-title">
          <h1 :title="selectedTab.name">{{ selectedTab.name }}</h1>
        </div>
        <div v-else class="topbar-title">
          <h1>总览</h1>
        </div>

        <div class="topbar-actions">
          <div v-if="selectedTab" class="topbar-tag-meta">
            <a
              class="icon-button topbar-tag-link"
              :href="selectedUrl"
              target="_blank"
              rel="noopener noreferrer"
              :title="`在新窗口打开 ${selectedTab.name}`"
              :aria-label="`在新窗口打开 ${selectedTab.name}`"
            >
              <ExternalLink :size="16" />
            </a>
            <StatusDot :status="statusMap[selectedTab.id]" show-label />
          </div>
          <LineSwitch
            :model-value="lineMode"
            :disabled="lineSwitching"
            @update:model-value="changeLineMode"
          />
          <ThemeMenu />
          <button
            type="button"
            class="icon-button"
            :title="selectedTab ? '刷新页面和状态' : '刷新状态'"
            :aria-label="selectedTab ? '刷新页面和状态' : '刷新状态'"
            :disabled="statusRefreshing"
            @click="refreshContextual"
          >
            <RefreshCw :size="18" :class="{ spin: statusRefreshing }" />
          </button>
        </div>
      </header>

      <div v-if="statusError || actionError" class="display-alerts" aria-live="polite">
        <div v-if="statusError" class="notice notice-warning">
          <AlertTriangle :size="18" />
          <div>
            <strong>状态刷新失败</strong>
            <span>{{ statusError }}</span>
          </div>
        </div>
        <div v-if="actionError" class="notice notice-danger">
          <AlertTriangle :size="18" />
          <div>
            <strong>操作失败</strong>
            <span>{{ actionError }}</span>
          </div>
        </div>
      </div>

      <main class="content" :class="{ 'content--frame': Boolean(selectedTab) }">
        <OverviewDashboard
          v-if="!selectedTab"
          :tabs="tabs"
          :groups="groups"
          :statuses="statusMap"
          :system="systemSnapshot"
          :containers="containersSnapshot"
          :line-mode="lineMode"
          @open-tab="selectTab"
        />

        <div v-else class="tag-stage">
          <Transition v-for="tag in loadedTags" :key="tag.id" name="frame" appear>
            <TagFrame
              v-show="selectedTab?.id === tag.id"
              :tag="tag"
              :line-mode="lineMode"
              :reload-signal="reloadSignals[tag.id] ?? 0"
            />
          </Transition>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import { syncServerBackground } from '../backgroundSync';
import { currentTagUrl } from '../utils';
import type {
  BootstrapResponse,
  ContainerSourceSnapshot,
  LineMode,
  StatusResponse,
  SystemSnapshot,
  Tag,
  TagStatus,
} from '../types';
import LineSwitch from '../components/LineSwitch.vue';
import OverviewDashboard from '../components/OverviewDashboard.vue';
import Sidebar from '../components/Sidebar.vue';
import StatusDot from '../components/StatusDot.vue';
import TagFrame from '../components/TagFrame.vue';
import ThemeMenu from '../components/ThemeMenu.vue';

const bootstrap = ref<BootstrapResponse | null>(null);
const status = ref<StatusResponse | null>(null);
const selectedId = ref<string | null>(null);
const loadedIds = ref<string[]>([]);
const mobileOpen = ref(false);
const statusRefreshing = ref(false);
const lineSwitching = ref(false);
const bootstrapError = ref('');
const statusError = ref('');
const actionError = ref('');
const reloadSignals = reactive<Record<string, number>>({});
const SIDEBAR_STORAGE_KEY = 'tabquay.sidebar.v1';
const LEGACY_SIDEBAR_STORAGE_KEY = 'tabdock.sidebar.v1';
const sidebarCollapsed = ref(readSidebarPreference());
let statusTimer: number | undefined;

const tabs = computed<Tag[]>(() => bootstrap.value?.tabs ?? []);
const groups = computed(() => bootstrap.value?.groups ?? []);
const panelTitle = computed(() => bootstrap.value?.panelTitle ?? 'TabQuay');
const user = computed(() => bootstrap.value?.user ?? '');
const lineMode = computed<LineMode>(
  () => status.value?.lineMode ?? bootstrap.value?.settings.lineMode ?? 'primary',
);

const selectedTab = computed<Tag | null>(
  () => tabs.value.find((tag) => tag.id === selectedId.value) ?? null,
);
const selectedUrl = computed(() =>
  selectedTab.value ? currentTagUrl(selectedTab.value, lineMode.value) : '',
);
const loadedTags = computed<Tag[]>(() =>
  loadedIds.value
    .map((id) => tabs.value.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => Boolean(tag)),
);

const statusMap = computed<Record<string, TagStatus>>(() =>
  Object.fromEntries((status.value?.tags ?? []).map((tagStatus) => [tagStatus.id, tagStatus])),
);

const systemSnapshot = computed<SystemSnapshot>(
  () =>
    status.value?.system ?? {
      configured: false,
      ok: false,
      stale: false,
      error: null,
      updatedAt: null,
      host: null,
      metrics: null,
    },
);

const containersSnapshot = computed<ContainerSourceSnapshot>(
  () =>
    status.value?.containers ?? {
      configured: false,
      ok: false,
      stale: false,
      error: null,
      updatedAt: null,
      total: 0,
      running: 0,
    },
);

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return error instanceof Error ? error.message : '未知错误';
}

function readSidebarPreference(): boolean {
  try {
    let value = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (value === null) {
      const legacyValue = window.localStorage.getItem(LEGACY_SIDEBAR_STORAGE_KEY);
      if (legacyValue !== null) {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, legacyValue);
        window.localStorage.removeItem(LEGACY_SIDEBAR_STORAGE_KEY);
        value = legacyValue;
      }
    }
    return value === 'collapsed';
  } catch {
    return false;
  }
}

function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed.value ? 'collapsed' : 'expanded');
  } catch {
    // The sidebar still works for the current page if local storage is unavailable.
  }
}

function parseTabFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('tab');
}

function syncSelectionFromUrl(): void {
  const requestedId = parseTabFromUrl();
  if (requestedId && tabs.value.some((tag) => tag.id === requestedId)) {
    selectedId.value = requestedId;
    if (!loadedIds.value.includes(requestedId)) {
      loadedIds.value = [...loadedIds.value, requestedId];
    }
  } else {
    selectedId.value = null;
  }
}

function writeTabToUrl(id: string | null): void {
  const url = new URL(window.location.href);
  if (id) {
    url.searchParams.set('tab', id);
  } else {
    url.searchParams.delete('tab');
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function selectTab(id: string | null): void {
  if (id) {
    if (!tabs.value.some((tag) => tag.id === id)) {
      return;
    }
    if (!loadedIds.value.includes(id)) {
      loadedIds.value = [...loadedIds.value, id];
    }
    selectedId.value = id;
  } else {
    selectedId.value = null;
  }
  writeTabToUrl(selectedId.value);
  mobileOpen.value = false;
}

async function refreshStatus(): Promise<void> {
  if (statusRefreshing.value) {
    return;
  }
  statusRefreshing.value = true;
  try {
    status.value = await api.getStatus();
    statusError.value = '';
  } catch (caught) {
    statusError.value = errorMessage(caught);
  } finally {
    statusRefreshing.value = false;
  }
}

function reloadTag(id: string): void {
  reloadSignals[id] = (reloadSignals[id] ?? 0) + 1;
}

function refreshContextual(): void {
  if (selectedTab.value) {
    reloadTag(selectedTab.value.id);
  }
  void refreshStatus();
}

async function initialize(): Promise<void> {
  bootstrapError.value = '';
  actionError.value = '';
  try {
    const response = await api.getBootstrap();
    bootstrap.value = response;
    void syncServerBackground(response.settings.backgroundUrl);
    document.title = `${response.panelTitle} · 总览`;
    syncSelectionFromUrl();
    await refreshStatus();
    startPolling();
  } catch (caught) {
    bootstrapError.value = errorMessage(caught);
  }
}

function startPolling(): void {
  if (statusTimer !== undefined) {
    window.clearInterval(statusTimer);
  }
  statusTimer = window.setInterval(() => {
    if (!document.hidden && !statusRefreshing.value) {
      void refreshStatus();
    }
  }, 5000);
}

async function changeLineMode(next: LineMode): Promise<void> {
  if (lineSwitching.value || next === lineMode.value) {
    return;
  }
  lineSwitching.value = true;
  actionError.value = '';
  try {
    const response = await api.setLineMode(next);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        settings: { ...bootstrap.value.settings, lineMode: response.lineMode },
      };
    }
    if (status.value) {
      status.value = { ...status.value, lineMode: response.lineMode };
    }
    await refreshStatus();
  } catch (caught) {
    actionError.value = errorMessage(caught);
  } finally {
    lineSwitching.value = false;
  }
}

async function logout(): Promise<void> {
  actionError.value = '';
  try {
    await api.logout();
    window.location.assign('/login');
  } catch (caught) {
    actionError.value = errorMessage(caught);
  }
}

function handlePopState(): void {
  syncSelectionFromUrl();
}

function handleVisibilityChange(): void {
  if (!document.hidden) {
    void refreshStatus();
  }
}

watch(
  [() => bootstrap.value?.panelTitle, selectedTab],
  ([title, tag]) => {
    const panelTitleValue = title ?? 'TabQuay';
    document.title = tag ? `${tag.name} · ${panelTitleValue}` : `${panelTitleValue} · 总览`;
  },
  { immediate: true },
);

onMounted(() => {
  void initialize();
  window.addEventListener('popstate', handlePopState);
  document.addEventListener('visibilitychange', handleVisibilityChange);
});

onBeforeUnmount(() => {
  if (statusTimer !== undefined) {
    window.clearInterval(statusTimer);
  }
  window.removeEventListener('popstate', handlePopState);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
});
</script>
