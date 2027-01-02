<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-backdrop command-backdrop" @click.self="$emit('close')">
        <section
          ref="dialog"
          class="command-palette"
          role="dialog"
          aria-modal="true"
          aria-label="快速搜索与命令"
        >
          <header class="command-input-wrap">
            <Search :size="18" aria-hidden="true" />
            <input
              ref="input"
              v-model="query"
              type="text"
              class="command-input"
              placeholder="搜索标签、分组、URL，或输入命令…"
              aria-label="快速搜索标签或命令"
              autocomplete="off"
              spellcheck="false"
              @keydown="handleKeydown"
            />
            <kbd class="command-kbd">Esc</kbd>
          </header>

          <div class="command-results" role="listbox" aria-label="搜索结果">
            <button
              v-for="(item, index) in results"
              :key="item.key"
              type="button"
              class="command-item"
              :class="{ active: index === activeIndex }"
              role="option"
              :aria-selected="index === activeIndex"
              @mousedown.prevent
              @mouseenter="activeIndex = index"
              @click="run(item, $event)"
            >
              <span class="command-item-icon" aria-hidden="true">
                <TagIcon v-if="item.kind === 'tag' && item.tag" :src="item.tag.iconUrl" :name="item.tag.name" :size="24" />
                <component :is="item.icon" v-else :size="18" />
              </span>
              <span class="command-item-copy">
                <strong>{{ item.label }}</strong>
                <small>{{ item.hint }}</small>
              </span>
              <span v-if="item.kind === 'tag'" class="command-item-action">Enter</span>
              <span v-else class="command-item-action">命令</span>
            </button>
            <div v-if="!results.length" class="command-empty">
              <Search :size="20" />
              <span>没有匹配的标签或命令</span>
            </div>
          </div>

          <footer class="command-footer">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>Enter</kbd> 打开</span>
            <span><kbd>Ctrl/Cmd</kbd> + <kbd>Enter</kbd> 悬浮打开</span>
            <span><kbd>Alt</kbd> + <kbd>Enter</kbd> 编辑</span>
            <span><kbd>Esc</kbd> 关闭</span>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue';
import {
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  Settings,
} from '@lucide/vue';
import type { Group, Tag } from '../types';
import { currentTagUrl, urlHost } from '../utils';
import TagIcon from './TagIcon.vue';

type CommandId = 'overview' | 'admin' | 'create' | 'refresh';

interface PaletteResult {
  key: string;
  kind: 'command' | 'tag';
  id: string;
  label: string;
  hint: string;
  icon?: Component;
  command?: CommandId;
  tag?: Tag;
}

interface PaletteCommand {
  id: CommandId;
  label: string;
  hint: string;
  icon: Component;
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    tabs: Tag[];
    groups?: Group[];
    recentTagIds?: string[];
  }>(),
  { groups: () => [], recentTagIds: () => [] },
);

const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'open-tab', id: string): void;
  (event: 'float-tab', id: string): void;
  (event: 'edit-tab', id: string): void;
  (event: 'command', command: CommandId): void;
}>();

const commands: PaletteCommand[] = [
  { id: 'overview', label: '打开总览', hint: '显示系统状态与快捷方式', icon: LayoutDashboard },
  { id: 'admin', label: '管理标签', hint: '进入标签、分组与备份管理', icon: Settings },
  { id: 'create', label: '新建标签', hint: '在当前页面打开新建窗口', icon: Plus },
  { id: 'refresh', label: '刷新当前页面和状态', hint: '重新检测状态与当前标签', icon: RefreshCw },
];

const query = ref('');
const activeIndex = ref(0);
const input = ref<HTMLInputElement | null>(null);
const dialog = ref<HTMLElement | null>(null);
let bodyWasLocked = false;
let previousOverflow = '';

const groupMap = computed(() => {
  const map = new Map<string, string>();
  for (const group of props.groups) {
    map.set(group.id, group.name);
  }
  return map;
});

const results = computed<PaletteResult[]>(() => {
  const normalized = query.value.trim().toLowerCase();
  const commandResults = commands
    .filter((command) => !normalized || command.label.toLowerCase().includes(normalized))
    .map<PaletteResult>((command) => ({
      key: `command:${command.id}`,
      kind: 'command',
      id: command.id,
      label: command.label,
      hint: command.hint,
      icon: command.icon,
      command: command.id,
    }));

  const tagMatches = props.tabs.filter((tag) => {
    if (!normalized) {
      return true;
    }
    const groupName = tag.groupId ? groupMap.value.get(tag.groupId) ?? '' : '';
    return [tag.name, groupName, tag.urlPrimary, tag.urlBackup]
      .join(' ')
      .toLowerCase()
      .includes(normalized);
  });

  let selectedTags = tagMatches;
  if (!normalized) {
    const recent = props.recentTagIds
      .map((id) => props.tabs.find((tag) => tag.id === id))
      .filter((tag): tag is Tag => Boolean(tag));
    selectedTags = recent.length ? recent : props.tabs.slice(0, 6);
  }

  const tagResults = selectedTags.slice(0, 24).map<PaletteResult>((tag) => {
    const groupName = tag.groupId ? groupMap.value.get(tag.groupId) : '';
    return {
      key: `tag:${tag.id}`,
      kind: 'tag',
      id: tag.id,
      label: tag.name,
      hint: [groupName, urlHost(currentTagUrl(tag, 'primary'))].filter(Boolean).join(' · '),
      tag,
    };
  });

  return [...commandResults, ...tagResults].slice(0, 40);
});

function lockBody(): void {
  if (bodyWasLocked) {
    return;
  }
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  bodyWasLocked = true;
}

function unlockBody(): void {
  if (!bodyWasLocked) {
    return;
  }
  document.body.style.overflow = previousOverflow;
  bodyWasLocked = false;
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      lockBody();
      query.value = '';
      activeIndex.value = 0;
      await nextTick();
      input.value?.focus();
    } else {
      unlockBody();
    }
  },
);

watch(query, () => {
  activeIndex.value = 0;
});

function moveActive(delta: number): void {
  if (!results.value.length) {
    return;
  }
  activeIndex.value = (activeIndex.value + delta + results.value.length) % results.value.length;
}

function run(item: PaletteResult, event: MouseEvent | KeyboardEvent): void {
  if (item.kind === 'command' && item.command) {
    emit('command', item.command);
  } else if (item.kind === 'tag') {
    if (event.ctrlKey || event.metaKey) {
      emit('float-tab', item.id);
    } else if (event.altKey) {
      emit('edit-tab', item.id);
    } else {
      emit('open-tab', item.id);
    }
  }
  emit('close');
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    moveActive(1);
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    moveActive(-1);
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (event.key === 'Enter') {
    const item = results.value[activeIndex.value];
    if (item) {
      event.preventDefault();
      run(item, event);
    }
  }
}

onBeforeUnmount(unlockBody);
</script>
