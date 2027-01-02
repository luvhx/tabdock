<template>
  <div class="admin-shell">
    <header class="admin-topbar">
      <div class="brand admin-brand">
        <div class="brand-mark" aria-hidden="true">
          <BrandLogo />
        </div>
        <div class="brand-copy">
          <strong>{{ panelTitle }}</strong>
        </div>
      </div>
      <div class="admin-topbar-actions">
        <RouterLink class="btn btn-secondary btn-sm" to="/">
          <ArrowLeft :size="15" />
          <span>返回展示</span>
        </RouterLink>
        <ThemeMenu />
        <div class="admin-user" :title="user">
          <span class="avatar" aria-hidden="true">
            <UserRound :size="16" :stroke-width="1.7" />
          </span>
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
            <h1>标签管理</h1>
          </div>
          <button type="button" class="btn btn-primary" @click="openCreate()">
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

        <section class="admin-group-panel" aria-labelledby="admin-group-title">
          <div class="admin-group-panel-head">
            <div class="admin-group-panel-title">
              <h2 id="admin-group-title">分组</h2>
              <span>{{ groups.length }} 个分组</span>
            </div>
            <form class="group-create-form" @submit.prevent="createGroup">
              <input
                v-model="newGroupName"
                type="text"
                maxlength="60"
                placeholder="新分组名称"
                aria-label="新分组名称"
                :disabled="groupBusy"
              />
              <button
                type="submit"
                class="btn btn-secondary btn-sm"
                :disabled="groupBusy || orderBusy || !newGroupName.trim()"
              >
                <Plus :size="15" />
                添加分组
              </button>
            </form>
          </div>

          <div v-if="adminSections.length" ref="groupListRef" class="admin-group-list">
            <section
              v-for="(section, sectionIndex) in adminSections"
              :key="section.id ?? '__ungrouped__'"
              class="admin-group-section"
            >
              <div
                class="admin-group-row"
                :class="{
                  'is-dragging': section.group && draggingGroupId === section.group.id,
                  'is-drop-target':
                    section.group && overGroupId === section.group.id && draggingGroupId !== section.group.id,
                }"
                :data-group-sort-id="section.group?.id"
              >
                <button
                  v-if="section.group"
                  type="button"
                  class="icon-button drag-handle"
                  title="拖拽排序；聚焦后可用上下方向键移动"
                  :aria-label="`拖拽排序分组：${section.group.name}`"
                  :disabled="groupSortDisabled"
                  @pointerdown="startGroupDrag($event, sectionIndex)"
                  @keydown="handleGroupSortKeydown($event, sectionIndex)"
                >
                  <GripVertical :size="18" />
                </button>
                <span v-else class="drag-spacer" aria-hidden="true"></span>

                <button
                  type="button"
                  class="icon-button group-toggle"
                  :class="{ expanded: isSectionExpanded(section.id) }"
                  :aria-expanded="isSectionExpanded(section.id)"
                  :aria-label="`${isSectionExpanded(section.id) ? '折叠' : '展开'}${section.title}`"
                  :title="isSectionExpanded(section.id) ? '折叠分组' : '展开分组'"
                  :disabled="section.group !== null && editingGroupId === section.group.id"
                  @click="toggleSection(section.id)"
                >
                  <ChevronRight :size="17" />
                </button>

                <div class="admin-group-identity">
                  <template v-if="section.group && editingGroupId === section.group.id">
                    <input
                      v-model="editingGroupName"
                      class="admin-group-input"
                      type="text"
                      maxlength="60"
                      :data-group-edit="section.group.id"
                      :disabled="groupBusy"
                      aria-label="分组名称"
                      @keydown.enter.prevent="saveGroupEdit(section.group)"
                      @keydown.esc.prevent="cancelGroupEdit"
                    />
                  </template>
                  <strong v-else>{{ section.title }}</strong>
                </div>

                <span class="admin-group-count">{{ section.tags.length }} 个标签</span>

                <div v-if="section.group" class="admin-group-actions">
                  <button
                    type="button"
                    class="icon-button"
                    :title="`在分组“${section.title}”下添加标签`"
                    :aria-label="`在分组“${section.title}”下添加标签`"
                    :disabled="groupBusy || orderBusy"
                    @click="openCreate(section.group.id)"
                  >
                    <Plus :size="17" />
                  </button>
                  <template v-if="editingGroupId === section.group.id">
                    <button
                      type="button"
                      class="icon-button"
                      title="保存"
                      aria-label="保存分组名称"
                      :disabled="groupBusy"
                      @click="saveGroupEdit(section.group)"
                    >
                      <Check :size="17" />
                    </button>
                    <button
                      type="button"
                      class="icon-button"
                      title="取消"
                      aria-label="取消编辑分组"
                      :disabled="groupBusy"
                      @click="cancelGroupEdit"
                    >
                      <X :size="17" />
                    </button>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      class="icon-button"
                      title="重命名分组"
                      aria-label="重命名分组"
                      :disabled="groupBusy || orderBusy"
                      @click="startGroupEdit(section.group)"
                    >
                      <Pencil :size="17" />
                    </button>
                    <button
                      type="button"
                      class="icon-button icon-button--danger"
                      title="删除分组"
                      aria-label="删除分组"
                      :disabled="groupBusy || orderBusy"
                      @click="deleteGroup(section.group)"
                    >
                      <Trash2 :size="17" />
                    </button>
                  </template>
                </div>
              </div>

              <div v-if="isSectionExpanded(section.id)" class="admin-group-tags" data-tag-list>
                <article
                  v-for="(tag, tagIndex) in section.tags"
                  :key="tag.id"
                  class="admin-row"
                  aria-haspopup="menu"
                  tabindex="0"
                  :class="{
                    'is-dragging': draggingTagId === tag.id,
                    'is-drop-target': overTagId === tag.id && draggingTagId !== tag.id,
                  }"
                  :data-tag-sort-id="tag.id"
                  @contextmenu="onAdminTagContextMenu($event, tag)"
                  @pointerdown="onAdminTagPointerDown($event, tag)"
                  @keydown="onAdminTagKeydown($event, tag)"
                  @dragstart.prevent
                >
                  <div class="admin-order">
                    <button
                      type="button"
                      class="icon-button drag-handle"
                      title="拖拽排序；聚焦后可用上下方向键移动"
                      :aria-label="`拖拽排序：${tag.name}`"
                      :disabled="orderBusy || groupBusy"
                      @pointerdown="beginTagDrag($event, tagIndex)"
                      @keydown="handleTagSortKeydown($event, tagIndex)"
                    >
                      <GripVertical :size="18" />
                    </button>
                  </div>

                  <div class="admin-identity">
                    <TagIcon :src="tag.iconUrl" :name="tag.name" :size="40" />
                    <div class="admin-name-block">
                      <strong>{{ tag.name }}</strong>
                      <span class="admin-meta">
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
                <div v-if="!section.tags.length" class="admin-group-empty-tags">这个分组还没有标签</div>
              </div>
            </section>
          </div>
          <div v-else class="admin-group-empty">还没有分组</div>
        </section>

        <div v-if="!tabs.length" class="empty-state empty-state--admin">
          <div class="empty-icon"><Plus :size="22" /></div>
          <strong>还没有标签</strong>
          <p>创建第一个标签后，它会同时出现在展示页侧边栏和总览快捷方式中。</p>
          <button type="button" class="btn btn-primary btn-sm" @click="openCreate()">
            <Plus :size="15" />
            添加标签
          </button>
        </div>
      </template>
    </main>

    <TagFormModal
      :open="modalOpen"
      :editing="editingTag"
      :initial-group-id="createInitialGroupId"
      :groups="groups"
      :containers="containerResponse?.containers ?? []"
      :containers-loading="containersLoading"
      :containers-error="containerResponse?.error ?? null"
      :saving="saving"
      :server-error="modalError"
      @close="closeModal"
      @save="saveTag"
    />

    <TagContextMenu
      :open="Boolean(adminTagMenu)"
      :x="adminTagMenu?.x ?? 0"
      :y="adminTagMenu?.y ?? 0"
      :title="adminTagMenu?.tag.name ?? ''"
      :items="adminMenuItems"
      @close="closeAdminTagMenu"
      @select="handleAdminTagMenuSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  AlertTriangle,
  ArrowUpRight,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  GripVertical,
  Loader2,
  LogOut,
  Pencil,
  PictureInPicture2,
  Plus,
  RefreshCw,
  Trash2,
  UserRound,
  X,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import { syncServerBackground } from '../backgroundSync';
import { useBranding } from '../branding';
import { showToast } from '../toast';
import type {
  BootstrapResponse,
  ContextMenuItem,
  ContainerOptionsResponse,
  Group,
  LineMode,
  StatusMode,
  StatusResponse,
  Tag,
  TagMenuAction,
  TagInput,
} from '../types';
import { copyToClipboard, currentTagUrl, formatTimestamp } from '../utils';
import { useTagMenu } from '../useTagMenu';
import BrandLogo from '../components/BrandLogo.vue';
import TagContextMenu from '../components/TagContextMenu.vue';
import TagFormModal from '../components/TagFormModal.vue';
import TagIcon from '../components/TagIcon.vue';
import ThemeMenu from '../components/ThemeMenu.vue';
import { useSortableDrag } from '../useSortableDrag';

interface AdminSection {
  id: string | null;
  title: string;
  group: Group | null;
  tags: Tag[];
}

const UNGROUPED_SECTION_KEY = '__ungrouped__';

const route = useRoute();
const router = useRouter();
const bootstrap = ref<BootstrapResponse | null>(null);
const status = ref<StatusResponse | null>(null);
const loading = ref(true);
const loadError = ref('');
const pageError = ref('');
const statusError = ref('');
const modalOpen = ref(false);
const editingTag = ref<Tag | null>(null);
const createInitialGroupId = ref<string | null>(null);
const modalError = ref('');
const saving = ref(false);
const orderBusy = ref(false);
const groupBusy = ref(false);
const containersLoading = ref(false);
const containerResponse = ref<ContainerOptionsResponse | null>(null);
const groupListRef = ref<HTMLElement | null>(null);
const newGroupName = ref('');
const editingGroupId = ref<string | null>(null);
const editingGroupName = ref('');
let statusTimer: number | undefined;

const tabs = computed(() => bootstrap.value?.tabs ?? []);
const groups = computed<Group[]>(() => bootstrap.value?.groups ?? []);
const adminSections = computed<AdminSection[]>(() => {
  const tagsByGroup = new Map<string, Tag[]>();
  const ungrouped: Tag[] = [];
  const knownGroupIds = new Set(groups.value.map((group) => group.id));

  for (const tag of tabs.value) {
    if (tag.groupId && knownGroupIds.has(tag.groupId)) {
      const existing = tagsByGroup.get(tag.groupId);
      if (existing) {
        existing.push(tag);
      } else {
        tagsByGroup.set(tag.groupId, [tag]);
      }
    } else {
      ungrouped.push(tag);
    }
  }

  const sections: AdminSection[] = groups.value.map((group) => ({
    id: group.id,
    title: group.name,
    group,
    tags: tagsByGroup.get(group.id) ?? [],
  }));
  if (ungrouped.length) {
    sections.push({ id: null, title: '未分组', group: null, tags: ungrouped });
  }
  return sections;
});

const adminMenuItems: ContextMenuItem[] = [
  { id: 'open', label: '打开', icon: ArrowUpRight },
  { id: 'float', label: '悬浮打开', icon: PictureInPicture2 },
  { id: 'new-window', label: '在新窗口打开', icon: ExternalLink },
  { id: 'copy-link', label: '复制链接', icon: Copy },
  { id: 'edit', label: '编辑标签', icon: Pencil, separatorBefore: true },
  { id: 'delete', label: '删除标签', icon: Trash2, danger: true, separatorBefore: true },
];

const {
  menu: adminTagMenu,
  closeMenu: closeAdminTagMenu,
  onContextMenu: onAdminTagContextMenuRaw,
  onPointerDown: onAdminTagMenuPointerDown,
  onKeydown: onAdminTagKeydown,
} = useTagMenu();

const adminLineMode = computed<LineMode>(
  () => status.value?.lineMode ?? bootstrap.value?.settings.lineMode ?? 'primary',
);

function onAdminTagContextMenu(event: MouseEvent, tag: Tag): void {
  onAdminTagContextMenuRaw(event, tag);
}

function onAdminTagPointerDown(event: PointerEvent, tag: Tag): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a, input, select, textarea')) {
    return;
  }
  onAdminTagMenuPointerDown(event, tag);
}

function handleAdminTagMenuSelect(action: TagMenuAction): void {
  const tag = adminTagMenu.value?.tag;
  closeAdminTagMenu();
  if (!tag) {
    return;
  }
  if (action === 'open') {
    void router.push({ path: '/', query: { tab: tag.id } });
  } else if (action === 'float') {
    void router.push({ path: '/', query: { float: tag.id } });
  } else if (action === 'new-window') {
    window.open(currentTagUrl(tag, adminLineMode.value), '_blank', 'noopener,noreferrer');
  } else if (action === 'copy-link') {
    const url = currentTagUrl(tag, adminLineMode.value);
    void copyToClipboard(url).then((copied) => {
      showToast(copied ? '已复制标签链接' : '复制链接失败', copied ? 'success' : 'error');
    });
  } else if (action === 'edit') {
    openEdit(tag);
  } else if (action === 'delete') {
    void deleteTag(tag);
  }
}
const groupSortDisabled = computed(
  () => orderBusy.value || groupBusy.value || editingGroupId.value !== null,
);
const expandedSections = ref<string[]>([]);

function sectionKey(groupId: string | null): string {
  return groupId ?? UNGROUPED_SECTION_KEY;
}

function isSectionExpanded(groupId: string | null): boolean {
  return expandedSections.value.includes(sectionKey(groupId));
}

function toggleSection(groupId: string | null): void {
  const key = sectionKey(groupId);
  expandedSections.value = expandedSections.value.includes(key)
    ? expandedSections.value.filter((item) => item !== key)
    : [...expandedSections.value, key];
}

function expandSection(groupId: string | null): void {
  const key = sectionKey(groupId);
  if (!expandedSections.value.includes(key)) {
    expandedSections.value = [...expandedSections.value, key];
  }
}

function groupTagCount(groupId: string): number {
  return tabs.value.reduce((count, tag) => count + (tag.groupId === groupId ? 1 : 0), 0);
}

function groupNameExists(name: string, excludeId?: string): boolean {
  const normalized = name.toLocaleLowerCase();
  return groups.value.some(
    (group) => group.id !== excludeId && group.name.toLocaleLowerCase() === normalized,
  );
}

const {
  draggingId: draggingTagId,
  overId: overTagId,
  start: startTagDragRaw,
  onKeydown: onTagKeydownRaw,
} = useSortableDrag({
  itemSelector: '[data-tag-sort-id]',
  disabled: () => orderBusy.value || groupBusy.value,
  onReorder: (ids) => reorderTagSubset(ids),
});

function tagListForEvent(event: Event): HTMLElement | null {
  return (
    (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('[data-tag-list]') ?? null
  );
}

function tagIdsIn(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-tag-sort-id]'))
    .map((element) => element.dataset.tagSortId)
    .filter((id): id is string => Boolean(id));
}

function beginTagDrag(event: PointerEvent, index: number): void {
  const container = tagListForEvent(event);
  if (!container) {
    return;
  }
  startTagDragRaw(event, index, { container, ids: tagIdsIn(container) });
}

function handleTagSortKeydown(event: KeyboardEvent, index: number): void {
  const container = tagListForEvent(event);
  if (!container) {
    return;
  }
  onTagKeydownRaw(event, index, { container, ids: tagIdsIn(container) });
}

const {
  draggingId: draggingGroupId,
  overId: overGroupId,
  start: startGroupDrag,
  onKeydown: handleGroupSortKeydown,
} = useSortableDrag({
  container: groupListRef,
  ids: () => groups.value.map((group) => group.id),
  itemSelector: '[data-group-sort-id]',
  disabled: () => groupSortDisabled.value,
  onReorder: (ids) => reorderGroupIds(ids),
});

const { branding, setBranding } = useBranding();
const panelTitle = computed(() => branding.panelTitle);
const user = computed(() => bootstrap.value?.user ?? '');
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
    setBranding({ panelTitle: response.panelTitle, logoUrl: response.logoUrl });
    void syncServerBackground(response.settings.backgroundUrl);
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
  if (!loadError.value) {
    applyEditQuery();
  }
}

function applyEditQuery(): void {
  const editId = typeof route.query.edit === 'string' ? route.query.edit : '';
  if (!editId) {
    return;
  }
  const tag = tabs.value.find((item) => item.id === editId);
  if (tag) {
    openEdit(tag);
  }
  const query = { ...route.query };
  delete query.edit;
  void router.replace({ path: '/admin', query });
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

function openCreate(groupId: string | null = null): void {
  editingTag.value = null;
  createInitialGroupId.value = groupId;
  modalError.value = '';
  modalOpen.value = true;
  void loadContainers();
}

function openEdit(tag: Tag): void {
  expandSection(tag.groupId);
  editingTag.value = tag;
  createInitialGroupId.value = null;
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
  createInitialGroupId.value = null;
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
      expandSection(updated.groupId);
    } else {
      const created = await api.createTab(input);
      bootstrap.value = {
        ...bootstrap.value,
        tabs: [...bootstrap.value.tabs, created],
      };
      expandSection(created.groupId);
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

async function reorderTagIds(ids: string[]): Promise<void> {
  if (orderBusy.value || groupBusy.value || !bootstrap.value) {
    return;
  }

  orderBusy.value = true;
  pageError.value = '';
  try {
    const response = await api.reorderTabs(ids);
    if (bootstrap.value) {
      bootstrap.value = { ...bootstrap.value, tabs: response.tabs };
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    orderBusy.value = false;
  }
}

async function reorderTagSubset(ids: string[]): Promise<void> {
  if (orderBusy.value || groupBusy.value || !bootstrap.value) {
    return;
  }
  const current = tabs.value;
  const wanted = new Set(ids);
  const byId = new Map(current.map((tag) => [tag.id, tag]));
  const positions: number[] = [];
  for (let index = 0; index < current.length; index += 1) {
    const tag = current[index];
    if (tag && wanted.has(tag.id)) {
      positions.push(index);
    }
  }
  if (positions.length !== ids.length) {
    return;
  }

  const nextTabs = [...current];
  for (let index = 0; index < positions.length; index += 1) {
    const tag = byId.get(ids[index]!);
    if (!tag) {
      return;
    }
    nextTabs[positions[index]!] = tag;
  }
  await reorderTagIds(nextTabs.map((tag) => tag.id));
}

async function reorderGroupIds(ids: string[]): Promise<void> {
  if (orderBusy.value || groupBusy.value || !bootstrap.value) {
    return;
  }

  orderBusy.value = true;
  pageError.value = '';
  try {
    const response = await api.reorderGroups(ids);
    if (bootstrap.value) {
      bootstrap.value = { ...bootstrap.value, groups: response.groups };
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    orderBusy.value = false;
  }
}

async function createGroup(): Promise<void> {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  const name = newGroupName.value.trim();
  if (!name) {
    return;
  }
  if (groupNameExists(name)) {
    pageError.value = '分组名称已存在';
    return;
  }

  groupBusy.value = true;
  pageError.value = '';
  try {
    const group = await api.createGroup(name);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        groups: [...bootstrap.value.groups, group],
      };
    }
    newGroupName.value = '';
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    groupBusy.value = false;
  }
}

function startGroupEdit(group: Group): void {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  pageError.value = '';
  editingGroupId.value = group.id;
  editingGroupName.value = group.name;
  void nextTick(() => {
    const input = document.querySelector<HTMLInputElement>(`[data-group-edit="${group.id}"]`);
    input?.focus();
    input?.select();
  });
}

function cancelGroupEdit(): void {
  editingGroupId.value = null;
  editingGroupName.value = '';
}

async function saveGroupEdit(group: Group): Promise<void> {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  const name = editingGroupName.value.trim();
  if (!name) {
    pageError.value = '请输入分组名称';
    return;
  }
  if (name === group.name) {
    cancelGroupEdit();
    return;
  }
  if (groupNameExists(name, group.id)) {
    pageError.value = '分组名称已存在';
    return;
  }

  groupBusy.value = true;
  pageError.value = '';
  try {
    const updated = await api.updateGroup(group.id, name);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        groups: bootstrap.value.groups.map((item) => (item.id === updated.id ? updated : item)),
      };
    }
    cancelGroupEdit();
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    groupBusy.value = false;
  }
}

async function deleteGroup(group: Group): Promise<void> {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  const count = groupTagCount(group.id);
  const message =
    count > 0
      ? `确定删除分组“${group.name}”吗？该分组下的 ${count} 个标签会变成未分组。`
      : `确定删除分组“${group.name}”吗？`;
  if (!window.confirm(message)) {
    return;
  }

  groupBusy.value = true;
  pageError.value = '';
  try {
    await api.deleteGroup(group.id);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        groups: bootstrap.value.groups.filter((item) => item.id !== group.id),
        tabs: bootstrap.value.tabs.map((tag) =>
          tag.groupId === group.id ? { ...tag, groupId: null } : tag,
        ),
      };
    }
    if (editingGroupId.value === group.id) {
      cancelGroupEdit();
    }
    expandedSections.value = expandedSections.value.filter((key) => key !== group.id);
    if (count > 0) {
      expandSection(null);
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    groupBusy.value = false;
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

watch(
  () => branding.panelTitle,
  (title) => {
    document.title = `标签管理 · ${title}`;
  },
  { immediate: true },
);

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
