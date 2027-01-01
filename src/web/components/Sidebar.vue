<template>
  <aside class="sidebar" :class="{ open: mobileOpen, 'is-collapsed': collapsed }">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <img class="brand-logo" src="/logo.svg" alt="" draggable="false" />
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
        <RouterLink class="side-add" to="/admin" title="管理标签" aria-label="管理标签">
          <Plus :size="15" />
        </RouterLink>
      </div>

      <div class="side-groups">
        <div
          v-for="group in tagGroups"
          :key="group.id ?? '__ungrouped__'"
          class="side-group"
        >
          <div v-if="group.title" class="side-group-title" :title="group.title">{{ group.title }}</div>
          <button
            v-for="tag in group.tags"
            :key="tag.id"
            type="button"
            class="side-item side-tag"
            :class="{ active: activeTabId === tag.id }"
            :aria-current="activeTabId === tag.id ? 'page' : undefined"
            :title="group.id && group.title ? `${group.title} / ${tag.name}` : tag.name"
            :aria-label="group.id && group.title ? `${group.title}：${tag.name}` : tag.name"
            @click="$emit('select', tag.id)"
          >
            <TagIcon :src="tag.iconUrl" :name="tag.name" :size="28" />
            <span class="side-tag-name">{{ tag.name }}</span>
            <StatusDot :status="statuses[tag.id]" />
          </button>
        </div>

        <RouterLink v-if="tabs.length === 0" class="side-empty" to="/admin">
          <Plus :size="15" />
          <span>添加第一个标签</span>
        </RouterLink>
      </div>
    </nav>

    <div class="side-footer">
      <RouterLink class="side-item side-admin-link" to="/admin" title="管理标签" aria-label="管理标签">
        <Settings :size="18" />
        <span class="side-item-label">管理标签</span>
      </RouterLink>
      <div class="side-user">
        <span class="avatar" aria-hidden="true">{{ userInitial }}</span>
        <div class="side-user-copy">
          <strong>{{ user }}</strong>
        </div>
        <button type="button" class="icon-button" title="退出登录" aria-label="退出登录" @click="$emit('logout')">
          <LogOut :size="18" />
        </button>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { LayoutDashboard, LogOut, Plus, Settings, X } from '@lucide/vue';
import type { Group, Tag, TagStatus } from '../types';
import { groupTags, initialForName } from '../utils';
import StatusDot from './StatusDot.vue';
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
  }>(),
  { groups: () => [], mobileOpen: false, collapsed: false },
);

const emit = defineEmits<{
  (event: 'select', id: string | null): void;
  (event: 'close'): void;
  (event: 'logout'): void;
}>();

const userInitial = computed(() => initialForName(props.user));
const tagGroups = computed(() => groupTags(props.tabs, props.groups));

// Keep emit referenced for template-only consumers and type checking.
void emit;
</script>
