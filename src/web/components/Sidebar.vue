<template>
  <aside class="sidebar" :class="{ open: mobileOpen, 'is-collapsed': collapsed }">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <BrandLogo />
      </div>
      <div class="brand-copy">
        <strong>{{ panelTitle }}</strong>
      </div>
      <button type="button" class="icon-button sidebar-close" aria-label="关闭侧边栏" @click="$emit('close')">
        <X :size="18" />
      </button>
    </div>

    <nav class="side-nav" aria-label="主导航">
      <button
        type="button"
        class="side-item side-overview"
        :class="{ active: activeTabId === null }"
        :aria-current="activeTabId === null ? 'page' : undefined"
        aria-label="总览"
        title="总览"
        @click="$emit('select', null)"
      >
        <LayoutDashboard :size="19" />
        <span class="side-item-label">总览</span>
      </button>

      <div class="side-section-head">
        <span class="side-section-label">标签</span>
        <button
          type="button"
          class="side-add"
          title="新建标签"
          aria-label="新建标签"
          @click="$emit('create')"
        >
          <Plus :size="15" />
        </button>
      </div>

      <div class="side-groups">
        <div
          v-for="group in tagGroups"
          :key="group.id ?? '__ungrouped__'"
          class="side-group"
        >
          <button
            v-if="group.title"
            type="button"
            class="side-group-title"
            :title="group.title"
            :aria-expanded="!isGroupCollapsed(group.id)"
            @click="toggleGroupCollapsed(group.id)"
          >
            <ChevronRight
              :size="12"
              class="side-group-chevron"
              :class="{ expanded: !isGroupCollapsed(group.id) }"
              aria-hidden="true"
            />
            <span>{{ group.title }}</span>
          </button>
          <template v-if="!isGroupCollapsed(group.id)">
            <button
              v-for="tag in group.tags"
              :key="tag.id"
              type="button"
              class="side-item side-tag"
              :class="{ active: activeTabId === tag.id }"
              :aria-current="activeTabId === tag.id ? 'page' : undefined"
              :aria-haspopup="'menu'"
              :title="group.id && group.title ? `${group.title} / ${tag.name}` : tag.name"
              :aria-label="group.id && group.title ? `${group.title}：${tag.name}` : tag.name"
              @click="selectTag(tag)"
              @contextmenu="onTagContextMenu($event, tag)"
              @pointerdown="onTagPointerDown($event, tag)"
              @keydown="onTagKeydown($event, tag)"
              @dragstart.prevent
            >
              <TagIcon :src="tag.iconUrl" :name="tag.name" :size="28" />
              <span class="side-tag-name">{{ tag.name }}</span>
              <StatusDot :status="statuses[tag.id]" />
            </button>
          </template>
        </div>

        <button v-if="tabs.length === 0" type="button" class="side-empty" @click="$emit('create')">
          <Plus :size="15" />
          <span>添加第一个标签</span>
        </button>
      </div>
    </nav>

    <div class="side-footer">
      <RouterLink class="side-item side-admin-link" to="/admin" title="管理" aria-label="管理">
        <Settings :size="18" />
        <span class="side-item-label">管理</span>
      </RouterLink>
      <div class="side-user">
        <span class="avatar" aria-hidden="true">
          <UserRound :size="17" :stroke-width="1.7" />
        </span>
        <div class="side-user-copy">
          <strong>{{ user }}</strong>
        </div>
        <button type="button" class="icon-button" title="退出登录" aria-label="退出登录" @click="$emit('logout')">
          <LogOut :size="18" />
        </button>
      </div>
    </div>

    <TagContextMenu
      :open="Boolean(tagMenu)"
      :x="tagMenu?.x ?? 0"
      :y="tagMenu?.y ?? 0"
      :title="tagMenu?.tag.name ?? ''"
      :items="menuItems"
      @close="closeMenu"
      @select="handleMenuSelect"
    />
  </aside>

  <Teleport to="body">
    <div
      v-if="dragPreview"
      class="tag-drag-preview"
      :style="{ transform: `translate(${dragPreview.x + 14}px, ${dragPreview.y + 14}px)` }"
      aria-hidden="true"
    >
      <TagIcon :src="dragPreview.tag.iconUrl" :name="dragPreview.tag.name" :size="36" />
      <span class="tag-drag-preview-copy">
        <strong>{{ dragPreview.tag.name }}</strong>
        <small>松开以悬浮打开</small>
      </span>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { RouterLink } from 'vue-router';
import {
  ArrowUpRight,
  ChevronRight,
  Copy,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Pencil,
  Pin,
  PictureInPicture2,
  Plus,
  Settings,
  UserRound,
  X,
} from '@lucide/vue';
import type { ContextMenuItem, Group, Tag, TagMenuAction, TagStatus } from '../types';
import { useTagMenu } from '../useTagMenu';
import { groupTags } from '../utils';
import {
  loadCollapsedGroupIds,
  loadPinnedTagIds,
  saveCollapsedGroupIds,
  savePinnedTagIds,
} from '../sidebarState';
import BrandLogo from './BrandLogo.vue';
import StatusDot from './StatusDot.vue';
import TagContextMenu from './TagContextMenu.vue';
import TagIcon from './TagIcon.vue';

const props = withDefaults(
  defineProps<{
    panelTitle: string;
    tabs: Tag[];
    groups?: Group[];
    statuses: Record<string, TagStatus>;
    activeTabId: string | null;
    user: string;
    mobileOpen?: boolean;
    collapsed?: boolean;
    recentTagIds?: string[];
  }>(),
  { groups: () => [], mobileOpen: false, collapsed: false, recentTagIds: () => [] },
);

const emit = defineEmits<{
  (event: 'select', id: string | null): void;
  (event: 'close'): void;
  (event: 'logout'): void;
  (event: 'create'): void;
  (event: 'menu-action', action: TagMenuAction, tag: Tag): void;
  (event: 'float', payload: { tagId: string; x: number; y: number }): void;
}>();

const collapsedGroupIds = ref<string[]>(loadCollapsedGroupIds());
const pinnedTagIds = ref<string[]>(loadPinnedTagIds());

const tagGroups = computed(() => {
  const pinnedSet = new Set(pinnedTagIds.value);
  const pinned = pinnedTagIds.value
    .map((id) => props.tabs.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => Boolean(tag));
  const remaining = props.tabs.filter((tag) => !pinnedSet.has(tag.id));
  const groups = groupTags(remaining, props.groups);
  const recent = props.recentTagIds
    .map((id) => props.tabs.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined && !pinnedSet.has(tag.id));
  const result: Array<{ id: string | null; title: string | null; tags: Tag[] }> = [];
  if (pinned.length) {
    result.push({ id: '__pinned__', title: '已固定', tags: pinned });
  }
  if (recent.length) {
    result.push({ id: '__recent__', title: '最近使用', tags: recent });
  }
  result.push(...groups);
  return result;
});

const menuItems = computed<ContextMenuItem[]>(() => {
  const pinned = Boolean(tagMenu.value && pinnedTagIds.value.includes(tagMenu.value.tag.id));
  return [
    { id: 'open', label: '打开', icon: ArrowUpRight },
    { id: 'float', label: '悬浮打开', icon: PictureInPicture2 },
    { id: 'new-window', label: '在新窗口打开', icon: ExternalLink },
    { id: 'copy-link', label: '复制链接', icon: Copy },
    { id: 'pin', label: pinned ? '取消固定' : '固定到顶部', icon: Pin, separatorBefore: true },
    { id: 'edit', label: '编辑标签', icon: Pencil },
  ];
});

const {
  menu: tagMenu,
  closeMenu,
  onContextMenu: onTagContextMenu,
  onPointerDown: onMenuPointerDown,
  onKeydown: onTagKeydown,
  consumeClick: consumeMenuClick,
} = useTagMenu();

interface DragState {
  tag: Tag;
  pointerId: number;
  startX: number;
  startY: number;
  source: HTMLElement;
  started: boolean;
}

let dragState: DragState | null = null;
const dragPreview = ref<{ tag: Tag; x: number; y: number } | null>(null);
let suppressDragClickUntil = 0;

function consumeDragClick(): boolean {
  return Date.now() < suppressDragClickUntil;
}

function selectTag(tag: Tag): void {
  if (consumeMenuClick() || consumeDragClick()) {
    return;
  }
  emit('select', tag.id);
}

function handleMenuSelect(action: TagMenuAction): void {
  const selectedTag = tagMenu.value?.tag;
  closeMenu();
  if (action === 'pin' && selectedTag) {
    togglePinnedTag(selectedTag.id);
    return;
  }
  if (selectedTag) {
    emit('menu-action', action, selectedTag);
  }
}

function groupStorageKey(id: string | null): string {
  return id ?? '__ungrouped__';
}

function isGroupCollapsed(id: string | null): boolean {
  return collapsedGroupIds.value.includes(groupStorageKey(id));
}

function toggleGroupCollapsed(id: string | null): void {
  const key = groupStorageKey(id);
  collapsedGroupIds.value = collapsedGroupIds.value.includes(key)
    ? collapsedGroupIds.value.filter((item) => item !== key)
    : [...collapsedGroupIds.value, key];
  saveCollapsedGroupIds(collapsedGroupIds.value);
}

function togglePinnedTag(id: string): void {
  pinnedTagIds.value = pinnedTagIds.value.includes(id)
    ? pinnedTagIds.value.filter((item) => item !== id)
    : [id, ...pinnedTagIds.value];
  savePinnedTagIds(pinnedTagIds.value);
}

function removeDragListeners(): void {
  window.removeEventListener('pointermove', handleDragMove);
  window.removeEventListener('pointerup', handleDragEnd);
  window.removeEventListener('pointercancel', handleDragCancel);
  window.removeEventListener('keydown', handleDragKeydown);
}

function cleanupDrag(): void {
  if (dragState) {
    try {
      if (dragState.source.hasPointerCapture(dragState.pointerId)) {
        dragState.source.releasePointerCapture(dragState.pointerId);
      }
    } catch {
      // Ignore pointer capture cleanup failures.
    }
  }
  removeDragListeners();
  dragState = null;
  dragPreview.value = null;
  document.body.classList.remove('is-tag-dragging');
}

function handleDragMove(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }
  if (!dragState.started && Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY) >= 6) {
    dragState.started = true;
    try {
      dragState.source.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort; window listeners still track the drag.
    }
    closeMenu();
    document.body.classList.add('is-tag-dragging');
  }
  if (!dragState.started) {
    return;
  }
  event.preventDefault();
  dragPreview.value = {
    tag: dragState.tag,
    x: event.clientX,
    y: event.clientY,
  };
}

function handleDragEnd(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }
  const state = dragState;
  cleanupDrag();
  if (state.started) {
    suppressDragClickUntil = Date.now() + 700;
    emit('float', { tagId: state.tag.id, x: event.clientX, y: event.clientY });
  }
}

function handleDragCancel(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }
  if (dragState.started) {
    suppressDragClickUntil = Date.now() + 700;
  }
  cleanupDrag();
}

function handleDragKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && dragState?.started) {
    suppressDragClickUntil = Date.now() + 700;
    cleanupDrag();
  }
}

function onTagPointerDown(event: PointerEvent, tag: Tag): void {
  onMenuPointerDown(event, tag);
  if (event.pointerType !== 'mouse' || event.button !== 0 || event.isPrimary === false) {
    return;
  }
  cleanupDrag();
  dragState = {
    tag,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    source: event.currentTarget as HTMLElement,
    started: false,
  };
  window.addEventListener('pointermove', handleDragMove);
  window.addEventListener('pointerup', handleDragEnd);
  window.addEventListener('pointercancel', handleDragCancel);
  window.addEventListener('keydown', handleDragKeydown);
}

onBeforeUnmount(cleanupDrag);
</script>
