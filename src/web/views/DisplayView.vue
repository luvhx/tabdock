<template>
  <div v-if="!bootstrap && !bootstrapError" class="page-loading page-loading--full">
    <Loader2 :size="30" class="spin" />
    <span>正在打开面板…</span>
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

  <div
    v-else
    class="display-shell"
    :class="{ 'sidebar-collapsed': sidebarCollapsed, 'is-resizing-sidebar': sidebarResizing }"
    :style="shellStyle"
  >
    <Sidebar
      :panel-title="panelTitle"
      :tabs="tabs"
      :groups="groups"
      :statuses="statusMap"
      :active-tab-id="selectedTab?.id ?? null"
      :user="user"
      :mobile-open="mobileOpen"
      :collapsed="sidebarCollapsed"
      :recent-tag-ids="recentTagIds"
      @select="openTagDefault"
      @create="openTagCreate"
      @menu-action="handleTagMenuAction"
      @float="handleSidebarFloat"
      @close="mobileOpen = false"
      @logout="logout"
    />
    <div
      v-if="!sidebarCollapsed"
      class="sidebar-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整侧边栏宽度"
      :aria-valuemin="MIN_SIDEBAR_WIDTH"
      :aria-valuemax="MAX_SIDEBAR_WIDTH"
      :aria-valuenow="sidebarWidth"
      title="拖动调整侧边栏宽度"
      tabindex="0"
      @pointerdown="startSidebarResize"
      @keydown="handleSidebarResizeKeydown"
    ></div>
    <div v-if="mobileOpen" class="sidebar-backdrop" aria-hidden="true" @click="mobileOpen = false"></div>

    <div class="display-main">
      <header
        class="topbar"
        @pointerdown="handleTopbarPointerDown"
        @pointerup="handleTopbarPointerUp"
        @pointercancel="handleTopbarPointerCancel"
      >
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

        <TransitionGroup
          name="minimized-chip"
          tag="div"
          class="topbar-minimized"
          aria-label="已最小化的悬浮窗口"
        >
          <button
            v-for="item in minimizedFloatingViews"
            :key="item.window.id"
            type="button"
            class="topbar-minimized-item"
            :title="`恢复悬浮窗口：${item.tag.name}`"
            :aria-label="`恢复悬浮窗口：${item.tag.name}`"
            @click="restoreFloatingWindow(item.window.id)"
          >
            <TagIcon :src="item.tag.iconUrl" :name="item.tag.name" :size="16" />
            <span>{{ item.tag.name }}</span>
          </button>
        </TransitionGroup>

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
          <button
            type="button"
            class="icon-button"
            title="快速搜索（Ctrl+K）"
            aria-label="快速搜索"
            @click="commandPaletteOpen = true"
          >
            <Search :size="18" />
          </button>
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
          @open-tab="openTagDefault"
          @menu-action="handleTagMenuAction"
        />

        <div v-else class="tag-stage">
          <Transition v-for="tag in loadedTags" :key="tag.id" name="frame" appear>
            <TagFrame
              v-show="selectedTab?.id === tag.id"
              :tag="tag"
              :line-mode="lineMode"
              :reload-signal="reloadSignals[tag.id] ?? 0"
              :active="selectedTab?.id === tag.id"
            />
          </Transition>
        </div>
      </main>
    </div>
  </div>

  <Teleport v-if="bootstrap" to="body">
    <Transition
      v-for="item in floatingWindowViews"
      :key="item.window.id"
      name="floating-window-minimize"
    >
      <FloatingTagWindow
        v-show="!item.window.minimized"
        :tag="item.tag"
        :line-mode="lineMode"
        :initial-x="item.window.x"
        :initial-y="item.window.y"
        :initial-width="item.window.width"
        :initial-height="item.window.height"
        :z-index="item.window.z"
        :active="item.window.id === activeFloatingId"
        @focus="focusFloatingWindow(item.window.id)"
        @close="closeFloatingWindow(item.window.id)"
        @minimize="minimizeFloatingWindow(item.window.id)"
      />
    </Transition>
  </Teleport>

  <CommandPalette
    :open="commandPaletteOpen"
    :tabs="tabs"
    :groups="groups"
    :recent-tag-ids="recentTagIds"
    @close="commandPaletteOpen = false"
    @open-tab="openTagDefault"
    @float-tab="openFloatingWindow"
    @edit-tab="handlePaletteEdit"
    @command="handlePaletteCommand"
  />

  <Teleport to="body">
    <Transition name="cross-site-hint-pop">
      <aside
        v-if="selectedCrossSiteHint"
        class="cross-site-hint-popover"
        role="status"
        aria-live="polite"
      >
        <Info :size="19" aria-hidden="true" />
        <div class="cross-site-hint-popover-copy">
          <strong>跨站登录提示</strong>
          <span>
            当前面板与“{{ selectedCrossSiteHint.tag.name }}”不在同一站点。部分服务在 iframe
            中可能无法保存登录 Cookie，表现为登录后跳回登录页或提示密码错误；如遇到，请在新窗口打开。
          </span>
        </div>
        <div class="cross-site-hint-popover-actions">
          <button
            type="button"
            class="btn btn-primary btn-sm"
            @click="openExternalTag(selectedCrossSiteHint.tag)"
          >
            <ExternalLink :size="14" />
            在新窗口打开
          </button>
          <button
            type="button"
            class="icon-button"
            title="关闭跨站提示"
            aria-label="关闭跨站登录提示"
            @click="dismissCrossSiteHint(selectedCrossSiteHint.key)"
          >
            <X :size="17" />
          </button>
        </div>
      </aside>
    </Transition>
  </Teleport>

  <TagFormModal
    :open="editModalOpen"
    :editing="editTag"
    :groups="groups"
    :containers="editContainers"
    :containers-loading="editContainersLoading"
    :containers-error="editContainersError"
    :saving="editSaving"
    :server-error="editError"
    @close="closeTagEdit"
    @save="saveTagEdit"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  AlertTriangle,
  ExternalLink,
  Info,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  X,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import { syncServerBackground } from '../backgroundSync';
import { useBranding } from '../branding';
import { showToast } from '../toast';
import {
  loadRecentTagIds,
  readLastTagId,
  rememberRecentTag,
  writeLastTagId,
} from '../navigationState';
import { persistFloatingWindows } from '../floatingPreferences';
import { shouldOpenTagExternally } from '../openMode';
import {
  crossSiteHintKey,
  isCrossSiteUrl,
  loadDismissedCrossSiteHints,
  rememberDismissedCrossSiteHint,
} from '../site';
import { copyToClipboard, currentTagUrl, groupTags } from '../utils';
import type {
  BootstrapResponse,
  ContainerSourceSnapshot,
  LineMode,
  OnePanelContainerOption,
  StatusResponse,
  SystemSnapshot,
  Tag,
  TagInput,
  TagMenuAction,
  TagStatus,
} from '../types';
import LineSwitch from '../components/LineSwitch.vue';
import CommandPalette from '../components/CommandPalette.vue';
import OverviewDashboard from '../components/OverviewDashboard.vue';
import Sidebar from '../components/Sidebar.vue';
import StatusDot from '../components/StatusDot.vue';
import TagFrame from '../components/TagFrame.vue';
import FloatingTagWindow from '../components/FloatingTagWindow.vue';
import TagFormModal from '../components/TagFormModal.vue';
import TagIcon from '../components/TagIcon.vue';
import ThemeMenu from '../components/ThemeMenu.vue';

const bootstrap = ref<BootstrapResponse | null>(null);
const router = useRouter();
const status = ref<StatusResponse | null>(null);
const selectedId = ref<string | null>(null);
const loadedIds = ref<string[]>([]);
const mobileOpen = ref(false);
const commandPaletteOpen = ref(false);
const recentTagIds = ref<string[]>(loadRecentTagIds());
const dismissedCrossSiteHints = ref<string[]>(loadDismissedCrossSiteHints());
const statusRefreshing = ref(false);
const lineSwitching = ref(false);
const bootstrapError = ref('');
const statusError = ref('');
const actionError = ref('');
const reloadSignals = reactive<Record<string, number>>({});
interface FloatingWindowState {
  id: string;
  tagId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  minimized: boolean;
}

const floatingWindows = ref<FloatingWindowState[]>([]);
const MAX_FLOATING_WINDOWS = 8;
const FLOATING_Z_BASE = 80;
let floatingWindowSequence = 0;
let nextFloatingZIndex = FLOATING_Z_BASE;
const SIDEBAR_STORAGE_KEY = 'tabquay.sidebar.v1';
const LEGACY_SIDEBAR_STORAGE_KEY = 'tabdock.sidebar.v1';
const SIDEBAR_WIDTH_STORAGE_KEY = 'tabquay.sidebar.width.v1';
const FLOATING_WINDOW_STORAGE_KEY = 'tabquay.floatingWindows.v1';
const DEFAULT_SIDEBAR_WIDTH = 232;
const MIN_SIDEBAR_WIDTH = 196;
const MAX_SIDEBAR_WIDTH = 320;
const LEGACY_DEFAULT_SIDEBAR_WIDTH = 272;
const sidebarCollapsed = ref(readSidebarPreference());
const sidebarWidth = ref(readSidebarWidth());
const sidebarResizing = ref(false);
const shellStyle = computed(() => ({ '--sidebar-width': `${sidebarWidth.value}px` }));
let resizeStartX = 0;
let resizeStartWidth = DEFAULT_SIDEBAR_WIDTH;
let statusTimer: number | undefined;
const { branding, setBranding } = useBranding();
const editTag = ref<Tag | null>(null);
const editModalOpen = ref(false);
const editSaving = ref(false);
const editError = ref('');
const editContainers = ref<OnePanelContainerOption[]>([]);
const editContainersLoading = ref(false);
const editContainersError = ref<string | null>(null);
interface FloatingStoredState {
  tagId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  minimized?: boolean;
}
let topbarSwipeStart: { pointerId: number; x: number; y: number; source: HTMLElement } | null = null;

const tabs = computed<Tag[]>(() => bootstrap.value?.tabs ?? []);
const groups = computed(() => bootstrap.value?.groups ?? []);
const panelTitle = computed(() => branding.panelTitle);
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
const selectedCrossSiteHint = computed(() => {
  if (!selectedTab.value) {
    return null;
  }
  const targetUrl = currentTagUrl(selectedTab.value, lineMode.value);
  if (!isCrossSiteUrl(window.location.origin, targetUrl)) {
    return null;
  }
  const key = crossSiteHintKey(selectedTab.value.id, targetUrl);
  if (dismissedCrossSiteHints.value.includes(key)) {
    return null;
  }
  return { tag: selectedTab.value, key };
});
const loadedTags = computed<Tag[]>(() =>
  loadedIds.value
    .map((id) => tabs.value.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => Boolean(tag)),
);

const floatingWindowViews = computed(() =>
  floatingWindows.value
    .map((windowState) => ({
      window: windowState,
      tag: tabs.value.find((tag) => tag.id === windowState.tagId),
    }))
    .filter((item): item is { window: FloatingWindowState; tag: Tag } => Boolean(item.tag)),
);
const activeFloatingId = computed(() => {
  const visibleWindows = floatingWindows.value.filter((windowState) => !windowState.minimized);
  if (!visibleWindows.length) {
    return null;
  }
  return visibleWindows.reduce((top, windowState) =>
    windowState.z > top.z ? windowState : top,
  ).id;
});
const minimizedFloatingViews = computed(() =>
  floatingWindowViews.value.filter((item) => item.window.minimized),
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

function clampSidebarWidth(value: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value)));
}

function readSidebarWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_SIDEBAR_WIDTH;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed === LEGACY_DEFAULT_SIDEBAR_WIDTH) {
      return DEFAULT_SIDEBAR_WIDTH;
    }
    return clampSidebarWidth(parsed);
  } catch {
    return DEFAULT_SIDEBAR_WIDTH;
  }
}

function persistSidebarWidth(): void {
  try {
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth.value));
  } catch {
    // Keep the current width for this page if local storage is unavailable.
  }
}

function handleSidebarResizeMove(event: PointerEvent): void {
  if (!sidebarResizing.value) {
    return;
  }
  event.preventDefault();
  sidebarWidth.value = clampSidebarWidth(resizeStartWidth + event.clientX - resizeStartX);
}

function handleSidebarResizeUp(): void {
  finishSidebarResize(true);
}

function handleSidebarResizeBlur(): void {
  finishSidebarResize(true);
}

function finishSidebarResize(commit: boolean): void {
  if (!sidebarResizing.value) {
    return;
  }
  sidebarResizing.value = false;
  document.body.classList.remove('is-sidebar-resizing');
  window.removeEventListener('pointermove', handleSidebarResizeMove);
  window.removeEventListener('pointerup', handleSidebarResizeUp);
  window.removeEventListener('pointercancel', handleSidebarResizeUp);
  window.removeEventListener('blur', handleSidebarResizeBlur);
  if (commit) {
    persistSidebarWidth();
  }
}

function startSidebarResize(event: PointerEvent): void {
  if (sidebarCollapsed.value || (event.pointerType === 'mouse' && event.button !== 0)) {
    return;
  }
  event.preventDefault();
  resizeStartX = event.clientX;
  resizeStartWidth = sidebarWidth.value;
  sidebarResizing.value = true;
  document.body.classList.add('is-sidebar-resizing');
  window.addEventListener('pointermove', handleSidebarResizeMove, { passive: false });
  window.addEventListener('pointerup', handleSidebarResizeUp);
  window.addEventListener('pointercancel', handleSidebarResizeUp);
  window.addEventListener('blur', handleSidebarResizeBlur);
}

function handleSidebarResizeKeydown(event: KeyboardEvent): void {
  if (sidebarCollapsed.value) {
    return;
  }
  let next = sidebarWidth.value;
  if (event.key === 'ArrowLeft') {
    next -= 16;
  } else if (event.key === 'ArrowRight') {
    next += 16;
  } else if (event.key === 'Home') {
    next = MIN_SIDEBAR_WIDTH;
  } else if (event.key === 'End') {
    next = MAX_SIDEBAR_WIDTH;
  } else {
    return;
  }
  event.preventDefault();
  next = clampSidebarWidth(next);
  if (next === sidebarWidth.value) {
    return;
  }
  sidebarWidth.value = next;
  persistSidebarWidth();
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

function parseFloatFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('float');
}

function removeFloatFromUrl(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('float')) {
    return;
  }
  url.searchParams.delete('float');
  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function syncSelectionFromUrl(): void {
  const requestedId = parseTabFromUrl();
  if (requestedId && tabs.value.some((tag) => tag.id === requestedId)) {
    selectedId.value = requestedId;
    if (!loadedIds.value.includes(requestedId)) {
      loadedIds.value = [...loadedIds.value, requestedId];
    }
    writeLastTagId(requestedId);
    recordRecentTag(requestedId);
  } else {
    const lastId = readLastTagId();
    const hasFloat = Boolean(parseFloatFromUrl());
    if (!hasFloat && lastId && tabs.value.some((tag) => tag.id === lastId)) {
      selectedId.value = lastId;
      if (!loadedIds.value.includes(lastId)) {
        loadedIds.value = [...loadedIds.value, lastId];
      }
    } else {
      selectedId.value = null;
    }
  }
}

function writeTabToUrl(id: string | null, mode: 'push' | 'replace' = 'push'): void {
  const url = new URL(window.location.href);
  if (id) {
    url.searchParams.set('tab', id);
  } else {
    url.searchParams.delete('tab');
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  const state = { tab: id };
  if (mode === 'replace') {
    window.history.replaceState(state, '', nextUrl);
  } else {
    window.history.pushState(state, '', nextUrl);
  }
}

function selectTab(id: string | null): void {
  const previousId = selectedId.value;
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
  if (selectedId.value !== previousId) {
    writeTabToUrl(selectedId.value);
  }
  writeLastTagId(selectedId.value);
  if (selectedId.value) {
    recordRecentTag(selectedId.value);
  }
  mobileOpen.value = false;
}

function openTagDefault(id: string | null): void {
  if (!id) {
    selectTab(null);
    return;
  }
  const tag = tabs.value.find((item) => item.id === id);
  if (!tag) {
    return;
  }
  mobileOpen.value = false;
  if (shouldOpenTagExternally(tag, groups.value, lineMode.value, window.location.origin)) {
    openExternalTag(tag);
    return;
  }
  selectTab(id);
}

function recordRecentTag(id: string): void {
  recentTagIds.value = rememberRecentTag(id, recentTagIds.value);
}

function dismissCrossSiteHint(key: string): void {
  dismissedCrossSiteHints.value = rememberDismissedCrossSiteHint(
    key,
    dismissedCrossSiteHints.value,
  );
}

function clampFloatingCoordinate(value: number, max: number): number {
  return Math.min(Math.max(8, value), Math.max(8, max));
}

function readStoredFloatingWindows(): FloatingStoredState[] {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(FLOATING_WINDOW_STORAGE_KEY) ?? '[]',
    ) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is FloatingStoredState => {
        if (!item || typeof item !== 'object') {
          return false;
        }
        const candidate = item as Partial<FloatingStoredState>;
        return (
          typeof candidate.tagId === 'string' &&
          typeof candidate.x === 'number' &&
          Number.isFinite(candidate.x) &&
          typeof candidate.y === 'number' &&
          Number.isFinite(candidate.y) &&
          typeof candidate.width === 'number' &&
          Number.isFinite(candidate.width) &&
          typeof candidate.height === 'number' &&
          Number.isFinite(candidate.height) &&
          typeof candidate.z === 'number' &&
          Number.isFinite(candidate.z)
        );
      })
      .slice(-MAX_FLOATING_WINDOWS);
  } catch {
    return [];
  }
}

function restoreFloatingWindows(currentTabs: Tag[]): void {
  if (!persistFloatingWindows.value) {
    return;
  }
  const stored = readStoredFloatingWindows().sort((left, right) => left.z - right.z);
  if (!stored.length) {
    return;
  }
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const restored: FloatingWindowState[] = [];
  for (const item of stored) {
    if (restored.length >= MAX_FLOATING_WINDOWS) {
      break;
    }
    if (!currentTabs.some((tag) => tag.id === item.tagId)) {
      continue;
    }
    if (restored.some((windowState) => windowState.tagId === item.tagId)) {
      continue;
    }
    const width = Math.min(Math.max(280, item.width), Math.max(280, viewportWidth - 16));
    const height = Math.min(Math.max(220, item.height), Math.max(220, viewportHeight - 16));
    restored.push({
      id: `floating-${++floatingWindowSequence}`,
      tagId: item.tagId,
      x: clampFloatingCoordinate(item.x, viewportWidth - width),
      y: clampFloatingCoordinate(item.y, viewportHeight - height),
      width,
      height,
      z: ++nextFloatingZIndex,
      minimized: Boolean(item.minimized),
    });
  }
  if (restored.length) {
    floatingWindows.value = restored;
  }
}

function saveFloatingWindows(): void {
  if (!persistFloatingWindows.value) {
    return;
  }
  try {
    const stored: FloatingStoredState[] = floatingWindows.value.map((windowState) => ({
      tagId: windowState.tagId,
      x: windowState.x,
      y: windowState.y,
      width: windowState.width,
      height: windowState.height,
      z: windowState.z,
      minimized: windowState.minimized,
    }));
    window.localStorage.setItem(FLOATING_WINDOW_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Persisting floating windows is best-effort.
  }
}

function openFloatingWindow(tagId: string, dropPoint?: { x: number; y: number }): void {
  const tag = tabs.value.find((item) => item.id === tagId);
  if (!tag) {
    return;
  }
  const existing = floatingWindows.value.find((windowState) => windowState.tagId === tagId);
  if (existing) {
    existing.minimized = false;
    focusFloatingWindow(existing.id);
    recordRecentTag(tagId);
    return;
  }
  if (floatingWindows.value.length >= MAX_FLOATING_WINDOWS) {
    showToast(`最多同时打开 ${MAX_FLOATING_WINDOWS} 个悬浮窗口`, 'error');
    return;
  }
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(560, viewportWidth - 16);
  const height = Math.min(400, viewportHeight - 16);
  let x = dropPoint ? dropPoint.x - width / 2 : (viewportWidth - width) / 2;
  let y = dropPoint ? dropPoint.y - 36 : Math.max(24, (viewportHeight - height) / 2 - 20);
  const cascade = floatingWindows.value.length * 18;
  x += cascade;
  y += cascade;
  const state: FloatingWindowState = {
    id: `floating-${++floatingWindowSequence}`,
    tagId,
    x: clampFloatingCoordinate(x, viewportWidth - width),
    y: clampFloatingCoordinate(y, viewportHeight - height),
    width,
    height,
    z: ++nextFloatingZIndex,
    minimized: false,
  };
  floatingWindows.value = [...floatingWindows.value, state];
  recordRecentTag(tagId);
}

function focusFloatingWindow(id: string): void {
  const target = floatingWindows.value.find((windowState) => windowState.id === id);
  if (!target) {
    return;
  }
  target.z = ++nextFloatingZIndex;
  if (nextFloatingZIndex >= FLOATING_Z_BASE + 12) {
    const ordered = [...floatingWindows.value].sort((left, right) => left.z - right.z);
    ordered.forEach((windowState, index) => {
      windowState.z = FLOATING_Z_BASE + index;
    });
    nextFloatingZIndex = FLOATING_Z_BASE + ordered.length;
  }
}

function closeFloatingWindow(id: string): void {
  floatingWindows.value = floatingWindows.value.filter((windowState) => windowState.id !== id);
}

function minimizeFloatingWindow(id: string): void {
  const target = floatingWindows.value.find((windowState) => windowState.id === id);
  if (target) {
    target.minimized = true;
  }
}

function restoreFloatingWindow(id: string): void {
  const target = floatingWindows.value.find((windowState) => windowState.id === id);
  if (!target) {
    return;
  }
  target.minimized = false;
  focusFloatingWindow(id);
}

function handlePaletteCommand(command: 'overview' | 'admin' | 'create' | 'refresh'): void {
  if (command === 'overview') {
    selectTab(null);
  } else if (command === 'admin') {
    void router.push('/admin');
  } else if (command === 'create') {
    openTagCreate();
  } else if (command === 'refresh') {
    refreshContextual();
  }
}

function handlePaletteEdit(id: string): void {
  const tag = tabs.value.find((item) => item.id === id);
  if (tag) {
    openTagEdit(tag);
  }
}

function orderedNavigationTabs(): Tag[] {
  return groupTags(tabs.value, groups.value).flatMap((group) => group.tags);
}

function handleTopbarPointerDown(event: PointerEvent): void {
  if (event.pointerType === 'mouse' || event.isPrimary === false) {
    return;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a, input, select, textarea')) {
    return;
  }
  const source = event.currentTarget as HTMLElement;
  topbarSwipeStart = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    source,
  };
  try {
    source.setPointerCapture(event.pointerId);
  } catch {
    // Pointer capture is best-effort; pointerup still bubbles on the topbar.
  }
}

function handleTopbarPointerUp(event: PointerEvent): void {
  const start = topbarSwipeStart;
  if (!start || start.pointerId !== event.pointerId) {
    return;
  }
  topbarSwipeStart = null;
  try {
    if (start.source.hasPointerCapture(event.pointerId)) {
      start.source.releasePointerCapture(event.pointerId);
    }
  } catch {
    // Ignore pointer capture cleanup failures.
  }
  if (!selectedTab.value) {
    return;
  }
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.5) {
    return;
  }
  const ordered = orderedNavigationTabs();
  const index = ordered.findIndex((tag) => tag.id === selectedTab.value?.id);
  if (index < 0) {
    return;
  }
  const next = index + (dx < 0 ? 1 : -1);
  if (next < 0 || next >= ordered.length) {
    return;
  }
  selectTab(ordered[next]!.id);
}

function handleTopbarPointerCancel(): void {
  topbarSwipeStart = null;
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    commandPaletteOpen.value = !commandPaletteOpen.value;
    return;
  }
  if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.altKey) {
    return;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
    return;
  }
  if (commandPaletteOpen.value || editModalOpen.value) {
    return;
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    switchRelativeTag(event.key === 'ArrowRight' ? 1 : -1);
    return;
  }
  const numberKey = /^Digit([1-9])$/.exec(event.code);
  if (numberKey) {
    const ordered = orderedNavigationTabs();
    const tag = ordered[Number(numberKey[1]) - 1];
    if (tag) {
      event.preventDefault();
      openTagDefault(tag.id);
    }
  }
}

function switchRelativeTag(delta: number): void {
  const ordered = orderedNavigationTabs();
  if (!ordered.length) {
    return;
  }
  const currentIndex = selectedTab.value
    ? ordered.findIndex((tag) => tag.id === selectedTab.value?.id)
    : -1;
  const nextIndex =
    currentIndex < 0
      ? delta > 0
        ? 0
        : ordered.length - 1
      : (currentIndex + delta + ordered.length) % ordered.length;
  const tag = ordered[nextIndex];
  if (tag) {
    openTagDefault(tag.id);
  }
}

function openExternalTag(tag: Tag): void {
  window.open(currentTagUrl(tag, lineMode.value), '_blank', 'noopener,noreferrer');
}

async function copyTagLink(tag: Tag): Promise<void> {
  const copied = await copyToClipboard(currentTagUrl(tag, lineMode.value));
  showToast(copied ? '已复制标签链接' : '复制链接失败', copied ? 'success' : 'error');
}

function handleTagMenuAction(action: TagMenuAction, tag: Tag): void {
  if (action === 'open') {
    openTagDefault(tag.id);
  } else if (action === 'float') {
    mobileOpen.value = false;
    openFloatingWindow(tag.id);
  } else if (action === 'new-window') {
    openExternalTag(tag);
  } else if (action === 'copy-link') {
    void copyTagLink(tag);
  } else if (action === 'edit') {
    openTagEdit(tag);
  }
}

async function loadEditContainers(): Promise<void> {
  editContainersLoading.value = true;
  try {
    const response = await api.getContainers();
    editContainers.value = response.containers;
    editContainersError.value = response.ok ? null : response.error ?? '读取容器列表失败';
  } catch (caught) {
    editContainers.value = [];
    editContainersError.value = errorMessage(caught);
  } finally {
    editContainersLoading.value = false;
  }
}

function openTagEdit(tag: Tag): void {
  editTag.value = tag;
  editError.value = '';
  editModalOpen.value = true;
  void loadEditContainers();
}

function openTagCreate(): void {
  editTag.value = null;
  editError.value = '';
  editModalOpen.value = true;
  void loadEditContainers();
}

function closeTagEdit(): void {
  if (editSaving.value) {
    return;
  }
  editModalOpen.value = false;
  editTag.value = null;
  editError.value = '';
}

async function saveTagEdit(input: TagInput): Promise<void> {
  if (editSaving.value || !bootstrap.value) {
    return;
  }
  editSaving.value = true;
  editError.value = '';
  try {
    if (editTag.value) {
      const updated = await api.updateTab(editTag.value.id, input);
      bootstrap.value = {
        ...bootstrap.value,
        tabs: bootstrap.value.tabs.map((tag) => (tag.id === updated.id ? updated : tag)),
      };
    } else {
      const created = await api.createTab(input);
      bootstrap.value = {
        ...bootstrap.value,
        tabs: [...bootstrap.value.tabs, created],
      };
    }
    editModalOpen.value = false;
    editTag.value = null;
    await refreshStatus();
  } catch (caught) {
    editError.value = errorMessage(caught);
  } finally {
    editSaving.value = false;
  }
}

function handleSidebarFloat(payload: { tagId: string; x: number; y: number }): void {
  const main = document.querySelector<HTMLElement>('.display-main');
  const rect = main?.getBoundingClientRect();
  if (!rect || payload.x < rect.left || payload.x > rect.right || payload.y < rect.top || payload.y > rect.bottom) {
    return;
  }
  openFloatingWindow(payload.tagId, { x: payload.x, y: payload.y });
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
    setBranding({ panelTitle: response.panelTitle, logoUrl: response.logoUrl });
    void syncServerBackground(response.settings.backgroundUrl);
    restoreFloatingWindows(response.tabs);
    document.title = `${response.panelTitle} · 总览`;
    syncSelectionFromUrl();
    const floatId = parseFloatFromUrl();
    if (floatId) {
      if (response.tabs.some((tag) => tag.id === floatId)) {
        openFloatingWindow(floatId);
      }
      removeFloatFromUrl();
    }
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
  mobileOpen.value = false;
}

function handleVisibilityChange(): void {
  if (!document.hidden) {
    void refreshStatus();
  }
}

watch(
  floatingWindows,
  () => {
    if (persistFloatingWindows.value) {
      saveFloatingWindows();
    }
  },
  { deep: true },
);

watch(persistFloatingWindows, (enabled) => {
  if (enabled) {
    saveFloatingWindows();
  } else {
    try {
      window.localStorage.removeItem(FLOATING_WINDOW_STORAGE_KEY);
    } catch {
      // Ignore unavailable local storage.
    }
  }
});

watch(
  [() => branding.panelTitle, selectedTab],
  ([title, tag]) => {
    const panelTitleValue = title;
    document.title = tag ? `${tag.name} · ${panelTitleValue}` : `${panelTitleValue} · 总览`;
  },
  { immediate: true },
);

onMounted(() => {
  void initialize();
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('keydown', handleGlobalKeydown);
  document.addEventListener('visibilitychange', handleVisibilityChange);
});

onBeforeUnmount(() => {
  if (statusTimer !== undefined) {
    window.clearInterval(statusTimer);
  }
  window.removeEventListener('popstate', handlePopState);
  window.removeEventListener('keydown', handleGlobalKeydown);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  finishSidebarResize(true);
});
</script>
