<template>
  <div class="admin-shell">
    <header class="admin-topbar">
      <div class="brand admin-brand">
        <div class="brand-mark" aria-hidden="true">
          <img class="brand-logo" src="/logo.svg" alt="" draggable="false" />
        </div>
        <div class="brand-copy">
          <strong>{{ panelTitle }}</strong>
          <span>标签管理</span>
        </div>
      </div>
      <div class="admin-topbar-actions">
        <RouterLink class="btn btn-secondary btn-sm" to="/">
          <ArrowLeft :size="15" />
          <span>返回展示</span>
        </RouterLink>
        <ThemeMenu />
        <div class="admin-user" :title="user">
          <span class="avatar" aria-hidden="true">{{ userInitial }}</span>
          <span>{{ user }}</span>
        </div>
        <button type="button" class="icon-button" title="退出登录" aria-label="退出登录" @click="logout">
          <LogOut :size="18" />
        </button>
      </div>
    </header>

    <main class="admin-main">
      <div v-if="loading" class="page-loading">
        <Loader2 :size="28" class="spin" />
        <span>正在读取标签配置…</span>
      </div>

      <div v-else-if="loadError" class="page-error">
        <AlertTriangle :size="26" />
        <strong>无法读取标签配置</strong>
        <span>{{ loadError }}</span>
        <button type="button" class="btn btn-primary btn-sm" @click="loadInitial">
          <RefreshCw :size="15" />
          重试
        </button>
      </div>

      <template v-else>
        <div class="admin-heading">
          <div>
            <p class="eyebrow">ADMIN</p>
            <h1>标签管理</h1>
            <p>添加、编辑、分组和排序标签；状态来源按标签选择一种。展示页和管理页共用同一个登录状态。</p>
          </div>
          <button type="button" class="btn btn-primary" @click="openCreate">
            <Plus :size="17" />
            添加标签
          </button>
        </div>

        <div v-if="pageError" class="notice notice-danger" role="alert">
          <AlertTriangle :size="18" />
          <div>
            <strong>操作失败</strong>
            <span>{{ pageError }}</span>
          </div>
        </div>

        <section class="admin-source-panel" aria-label="数据源状态">
          <div class="source-item">
            <span class="source-item-label">1Panel 主机状态</span>
            <span class="source-pill" :class="hostSourceClass">
              <span class="source-chip-dot" aria-hidden="true"></span>
              {{ hostSourceText }}
            </span>
          </div>
          <div class="source-item">
            <span class="source-item-label">1Panel 容器状态</span>
            <span class="source-pill" :class="containerSourceClass">
              <span class="source-chip-dot" aria-hidden="true"></span>
              {{ containerSourceText }}
            </span>
          </div>
          <div class="source-item">
            <span class="source-item-label">数据更新时间</span>
            <span class="source-item-value">{{ formatTimestamp(status?.system.updatedAt) }}</span>
          </div>
          <div class="source-item">
            <span class="source-item-label">当前线路</span>
            <span class="source-item-value">{{ lineModeLabel }}</span>
          </div>
        </section>

        <div v-if="statusError" class="notice notice-warning" role="status">
          <AlertTriangle :size="18" />
          <div>
            <strong>状态刷新失败</strong>
            <span>{{ statusError }}</span>
          </div>
        </div>

        <div v-if="tabs.length" class="admin-list-head" aria-hidden="true">
          <span>排序</span>
          <span>标签</span>
          <span>线路 URL</span>
          <span>状态来源</span>
          <span>操作</span>
        </div>

        <div v-if="tabs.length" class="admin-list">
          <article v-for="(tag, index) in tabs" :key="tag.id" class="admin-row">
            <div class="admin-order">
              <button
                type="button"
                class="icon-button"
                title="上移"
                aria-label="上移"
                :disabled="index === 0 || orderBusy"
                @click="moveTag(index, -1)"
              >
                <ChevronUp :size="17" />
              </button>
              <button
                type="button"
                class="icon-button"
                title="下移"
                aria-label="下移"
                :disabled="index === tabs.length - 1 || orderBusy"
                @click="moveTag(index, 1)"
              >
                <ChevronDown :size="17" />
              </button>
            </div>

            <div class="admin-identity">
              <TagIcon :src="tag.iconUrl" :name="tag.name" :size="40" />
              <div class="admin-name-block">
                <strong>{{ tag.name }}</strong>
                <span class="admin-meta">
                  <span class="admin-group">{{ tag.group || '未分组' }}</span>
                  <span class="admin-id">#{{ tag.id.slice(0, 8) }}</span>
                </span>
              </div>
            </div>

            <div class="admin-urls">
              <span class="admin-url">
                <em>主</em>
                <code :title="tag.urlPrimary">{{ tag.urlPrimary }}</code>
              </span>
              <span class="admin-url">
                <em>备</em>
                <code v-if="tag.urlBackup" :title="tag.urlBackup">{{ tag.urlBackup }}</code>
                <span v-else class="admin-url-empty">未设置备用地址</span>
              </span>
            </div>

            <div class="admin-status">
              <span class="status-mode-badge" :class="`mode-${tag.statusMode}`">
                {{ statusModeLabel(tag.statusMode) }}
              </span>
              <span v-if="tag.statusMode === 'onepanel'" class="admin-status-detail" :title="tag.containers.join('、')">
                {{ tag.containers.length ? tag.containers.join('、') : '未选择容器' }}
              </span>
              <span v-else-if="tag.statusMode === 'http'" class="admin-status-detail">跟随当前线路 URL</span>
              <span v-else class="admin-status-detail">仅显示标签</span>
            </div>

            <div class="admin-row-actions">
              <button type="button" class="icon-button" title="编辑" aria-label="编辑" @click="openEdit(tag)">
                <Pencil :size="17" />
              </button>
              <button
                type="button"
                class="icon-button icon-button--danger"
                title="删除"
                aria-label="删除"
                @click="deleteTag(tag)"
              >
                <Trash2 :size="17" />
              </button>
            </div>
          </article>
        </div>

        <div v-else class="empty-state empty-state--admin">
          <div class="empty-icon"><Plus :size="22" /></div>
          <strong>还没有标签</strong>
          <p>创建第一个标签后，它会同时出现在展示页侧边栏和总览快捷方式中。</p>
          <button type="button" class="btn btn-primary btn-sm" @click="openCreate">
            <Plus :size="15" />
            添加标签
          </button>
        </div>
      </template>
    </main>

    <TagFormModal
      :open="modalOpen"
      :editing="editingTag"
      :groups="groupOptions"
      :containers="containerResponse?.containers ?? []"
      :containers-loading="containersLoading"
      :containers-error="containerResponse?.error ?? null"
      :saving="saving"
      :server-error="modalError"
      @close="closeModal"
      @save="saveTag"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import type {
  BootstrapResponse,
  ContainerOptionsResponse,
  StatusMode,
  StatusResponse,
  Tag,
  TagInput,
} from '../types';
import { formatTimestamp, initialForName } from '../utils';
import TagFormModal from '../components/TagFormModal.vue';
import TagIcon from '../components/TagIcon.vue';
import ThemeMenu from '../components/ThemeMenu.vue';

const bootstrap = ref<BootstrapResponse | null>(null);
const status = ref<StatusResponse | null>(null);
const loading = ref(true);
const loadError = ref('');
const pageError = ref('');
const statusError = ref('');
const modalOpen = ref(false);
const editingTag = ref<Tag | null>(null);
const modalError = ref('');
const saving = ref(false);
const orderBusy = ref(false);
const containersLoading = ref(false);
const containerResponse = ref<ContainerOptionsResponse | null>(null);
let statusTimer: number | undefined;

const tabs = computed(() => bootstrap.value?.tabs ?? []);
const groupOptions = computed(() => {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const tag of tabs.value) {
    const group = tag.group?.trim() ?? '';
    if (group && !seen.has(group)) {
      seen.add(group);
      names.push(group);
    }
  }
  return names;
});
const panelTitle = computed(() => bootstrap.value?.panelTitle ?? 'TabDock');
const user = computed(() => bootstrap.value?.user ?? '');
const userInitial = computed(() => initialForName(user.value));
const lineModeLabel = computed(() => {
  const mode = status.value?.lineMode ?? bootstrap.value?.settings.lineMode;
  if (!mode) {
    return '—';
  }
  return mode === 'backup' ? '备用线路' : '主线路';
});

const hostSourceText = computed(() => {
  if (!status.value) {
    return '读取中';
  }
  if (!status.value.system.configured) {
    return '未配置 1Panel';
  }
  if (status.value.system.ok) {
    return '正常';
  }
  if (!status.value.system.error && !status.value.system.updatedAt) {
    return '读取中';
  }
  return status.value.system.stale ? '数据已过期' : '不可用';
});

const hostSourceClass = computed(() => {
  if (!status.value || !status.value.system.configured) {
    return 'is-offline';
  }
  if (status.value.system.ok) {
    return 'is-online';
  }
  return status.value.system.stale ? 'is-stale' : 'is-offline';
});

const containerSourceText = computed(() => {
  if (!status.value) {
    return '读取中';
  }
  if (!status.value.containers.configured) {
    return '未配置 1Panel';
  }
  if (status.value.containers.ok) {
    return `${status.value.containers.running}/${status.value.containers.total} 运行中`;
  }
  if (!status.value.containers.error && !status.value.containers.updatedAt) {
    return '读取中';
  }
  return status.value.containers.stale ? '数据已过期' : '不可用';
});

const containerSourceClass = computed(() => {
  if (!status.value || !status.value.containers.configured) {
    return 'is-offline';
  }
  if (status.value.containers.ok) {
    return 'is-online';
  }
  return status.value.containers.stale ? 'is-stale' : 'is-offline';
});

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return error instanceof Error ? error.message : '未知错误';
}

function statusModeLabel(mode: StatusMode): string {
  switch (mode) {
    case 'onepanel':
      return '1Panel 容器';
    case 'http':
      return 'HTTP 探测';
    default:
      return '不显示状态';
  }
}

async function loadInitial(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await api.getBootstrap();
    bootstrap.value = response;
    document.title = `标签管理 · ${response.panelTitle}`;
    try {
      status.value = await api.getStatus();
      statusError.value = '';
    } catch (caught) {
      statusError.value = errorMessage(caught);
    }
  } catch (caught) {
    loadError.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}

async function refreshStatus(): Promise<void> {
  try {
    status.value = await api.getStatus();
    statusError.value = '';
  } catch (caught) {
    statusError.value = errorMessage(caught);
  }
}

async function loadContainers(): Promise<void> {
  containersLoading.value = true;
  try {
    containerResponse.value = await api.getContainers();
  } catch (caught) {
    containerResponse.value = {
      ok: false,
      error: errorMessage(caught),
      updatedAt: null,
      containers: [],
    };
  } finally {
    containersLoading.value = false;
  }
}

function openCreate(): void {
  editingTag.value = null;
  modalError.value = '';
  modalOpen.value = true;
  void loadContainers();
}

function openEdit(tag: Tag): void {
  editingTag.value = tag;
  modalError.value = '';
  modalOpen.value = true;
  void loadContainers();
}

function closeModal(): void {
  if (saving.value) {
    return;
  }
  modalOpen.value = false;
  editingTag.value = null;
  modalError.value = '';
}

async function saveTag(input: TagInput): Promise<void> {
  if (saving.value || !bootstrap.value) {
    return;
  }

  saving.value = true;
  modalError.value = '';
  pageError.value = '';
  try {
    if (editingTag.value) {
      const updated = await api.updateTab(editingTag.value.id, input);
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
    modalOpen.value = false;
    editingTag.value = null;
    await refreshStatus();
  } catch (caught) {
    modalError.value = errorMessage(caught);
  } finally {
    saving.value = false;
  }
}

async function deleteTag(tag: Tag): Promise<void> {
  if (!window.confirm(`确定删除标签“${tag.name}”吗？该操作不可撤销。`)) {
    return;
  }
  pageError.value = '';
  try {
    await api.deleteTab(tag.id);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        tabs: bootstrap.value.tabs.filter((item) => item.id !== tag.id),
      };
    }
    await refreshStatus();
  } catch (caught) {
    pageError.value = errorMessage(caught);
  }
}

async function moveTag(index: number, delta: -1 | 1): Promise<void> {
  if (orderBusy.value || !bootstrap.value) {
    return;
  }
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= bootstrap.value.tabs.length) {
    return;
  }

  const nextTabs = [...bootstrap.value.tabs];
  const [moved] = nextTabs.splice(index, 1);
  if (!moved) {
    return;
  }
  nextTabs.splice(targetIndex, 0, moved);

  orderBusy.value = true;
  pageError.value = '';
  try {
    const response = await api.reorderTabs(nextTabs.map((tag) => tag.id));
    if (bootstrap.value) {
      bootstrap.value = { ...bootstrap.value, tabs: response.tabs };
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    orderBusy.value = false;
  }
}

async function logout(): Promise<void> {
  try {
    await api.logout();
    window.location.assign('/login');
  } catch (caught) {
    pageError.value = errorMessage(caught);
  }
}

onMounted(() => {
  void loadInitial();
  statusTimer = window.setInterval(() => {
    if (!document.hidden && !modalOpen.value) {
      void refreshStatus();
    }
  }, 15000);
});

onBeforeUnmount(() => {
  if (statusTimer !== undefined) {
    window.clearInterval(statusTimer);
  }
});
</script>
