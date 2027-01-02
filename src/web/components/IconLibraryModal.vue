<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-backdrop icon-library-backdrop" @click.self="close">
        <section
          class="modal-card icon-library-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="icon-library-title"
          tabindex="-1"
        >
          <header class="modal-header">
            <div>
              <h2 id="icon-library-title">选择图标</h2>
              <p class="icon-library-subtitle">搜索 Iconify、Dashboard Icons 或本地图标，选中后直接填入图标 URL</p>
            </div>
            <button type="button" class="icon-button" title="关闭" aria-label="关闭" @click="close">
              <X :size="19" />
            </button>
          </header>

          <div class="modal-body icon-library-body">
            <div class="icon-library-controls">
              <label class="icon-library-search">
                <Search :size="17" aria-hidden="true" />
                <input
                  ref="searchInput"
                  v-model="query"
                  type="search"
                  autocomplete="off"
                  spellcheck="false"
                  maxlength="80"
                  placeholder="搜索图标，例如 github、server、nas"
                  aria-label="搜索图标"
                />
              </label>
              <UiSelect
                v-model="library"
                class="icon-library-select"
                aria-label="图标库"
                :options="libraryOptions"
              />
            </div>

            <div v-if="library === 'local'" class="icon-library-local-tools">
              <span class="icon-library-local-note">
                {{ cleanupNotice || '清理时会保留标签和站点标识正在使用的图标。' }}
              </span>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="cleaning || loading"
                @click="cleanupUnused"
              >
                <Loader2 v-if="cleaning" :size="14" class="spin" />
                <Trash2 v-else :size="14" />
                清理未使用
              </button>
            </div>

            <div class="icon-library-suggestions">
              <span>试试：</span>
              <button
                v-for="term in SUGGESTIONS"
                :key="term"
                type="button"
                class="icon-library-chip"
                @click="useSuggestion(term)"
              >
                {{ term }}
              </button>
            </div>

            <div v-if="loading" class="icon-library-state" role="status">
              <Loader2 :size="22" class="spin" />
              <span>正在搜索图标…</span>
            </div>
            <div v-else-if="error" class="icon-library-state icon-library-error" role="alert">
              <AlertTriangle :size="18" />
              <span>{{ error }}</span>
              <button type="button" class="btn btn-secondary btn-sm" @click="runSearch">
                <RefreshCw :size="14" />
                重试
              </button>
            </div>
            <template v-else-if="icons.length">
              <p class="icon-library-summary" aria-live="polite">
                找到 {{ total }} 个图标
                <span v-if="total > icons.length">，显示前 {{ icons.length }} 个</span>
              </p>
              <div class="icon-library-grid">
                <button
                  v-for="icon in icons"
                  :key="icon.id"
                  type="button"
                  class="icon-library-item"
                  :class="{ selected: currentUrl === icon.url }"
                  :title="`${icon.collection} · ${icon.id}`"
                  @click="selectIcon(icon)"
                >
                  <span class="icon-library-preview" :style="iconStyle(icon.name)">
                    <img
                      v-if="!failedPreviews[icon.id]"
                      :src="icon.previewUrl"
                      :alt="icon.id"
                      decoding="async"
                      @error="markPreviewFailed(icon.id)"
                    />
                    <span v-else class="icon-library-preview-fallback">
                      {{ icon.name.slice(0, 1).toUpperCase() }}
                    </span>
                  </span>
                  <span class="icon-library-name">{{ icon.name }}</span>
                  <span class="icon-library-source">{{ icon.collection }}</span>
                </button>
              </div>
            </template>
            <div v-else class="icon-library-state">
              <Search :size="22" />
              <span>{{ emptyMessage }}</span>
            </div>
          </div>

          <footer class="modal-footer icon-library-footer">
            <p class="icon-library-note">
              图标来自
              <a href="https://iconify.design/" target="_blank" rel="noopener noreferrer">Iconify</a>
              和
              <a href="https://dashboardicons.com/" target="_blank" rel="noopener noreferrer">Dashboard Icons</a>
              及其上游图标库；本地图标保存在服务端 data/icons。请遵守各自图标许可。
            </p>
            <button type="button" class="btn btn-secondary" @click="close">取消</button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { AlertTriangle, Loader2, RefreshCw, Search, Trash2, X } from '@lucide/vue';
import { api } from '../api';
import type { IconSearchItem, SelectOption } from '../types';
import { iconStyle } from '../utils';
import UiSelect from './UiSelect.vue';

interface LibraryGroup {
  label: string;
  items: Array<{ value: string; label: string }>;
}

const LIBRARY_GROUPS: LibraryGroup[] = [
  {
    label: '本地图标',
    items: [{ value: 'local', label: '全部本地图标' }],
  },
  {
    label: '自托管应用',
    items: [{ value: 'dashboard-icons', label: 'Dashboard Icons' }],
  },
  {
    label: '应用 Logo',
    items: [
      { value: 'logos', label: 'SVG Logos' },
      { value: 'simple-icons', label: 'Simple Icons' },
      { value: 'skill-icons', label: 'Skill Icons' },
      { value: 'devicon', label: 'Devicon' },
    ],
  },
  {
    label: '线性图标',
    items: [
      { value: 'lucide', label: 'Lucide' },
      { value: 'tabler', label: 'Tabler Icons' },
      { value: 'ph', label: 'Phosphor' },
      { value: 'ri', label: 'Remix Icon' },
    ],
  },
  {
    label: 'Material 与其他',
    items: [
      { value: 'mdi', label: 'Material Design Icons' },
      { value: 'material-symbols', label: 'Material Symbols' },
      { value: 'fa6-brands', label: 'Font Awesome Brands' },
      { value: 'fa6-solid', label: 'Font Awesome Solid' },
    ],
  },
];
const SUGGESTIONS = ['github', 'docker', 'server', 'nas', 'home', 'media', 'music', 'photos'];

const props = withDefaults(
  defineProps<{
    open: boolean;
    initialQuery?: string;
    currentUrl?: string;
  }>(),
  { initialQuery: '', currentUrl: '' },
);

const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'select', url: string): void;
}>();

const searchInput = ref<HTMLInputElement | null>(null);
const query = ref('');
const library = ref('all');
const libraryOptions = computed<SelectOption<string>[]>(() => [
  { value: 'all', label: '全部图标库' },
  ...LIBRARY_GROUPS.flatMap((group) =>
    group.items.map((item) => ({ value: item.value, label: `${group.label} · ${item.label}` })),
  ),
]);
const icons = ref<IconSearchItem[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref('');
const cleaning = ref(false);
const cleanupNotice = ref('');
const failedPreviews = ref<Record<string, boolean>>({});
let searchTimer: number | undefined;
let activeController: AbortController | null = null;
const emptyMessage = computed(() => {
  if (query.value.trim()) {
    return '没有找到匹配的图标，试试其他关键词或图标库。';
  }
  if (library.value === 'local') {
    return '还没有本地图标，请先在标签编辑弹窗上传或从标签 URL 获取。';
  }
  return '输入关键词开始搜索';
});

function initialSearchQuery(): string {
  const candidate = props.initialQuery.trim();
  return /^[\x20-\x7e]+$/.test(candidate) ? candidate : '';
}

function cancelPending(): void {
  if (searchTimer !== undefined) {
    window.clearTimeout(searchTimer);
    searchTimer = undefined;
  }
  activeController?.abort();
  activeController = null;
  loading.value = false;
}

function scheduleSearch(): void {
  if (searchTimer !== undefined) {
    window.clearTimeout(searchTimer);
  }
  searchTimer = window.setTimeout(() => {
    searchTimer = undefined;
    void runSearch();
  }, 280);
}

async function runSearch(): Promise<void> {
  const term = query.value.trim();
  if ((!term && library.value !== 'local') || !props.open) {
    return;
  }
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  loading.value = true;
  error.value = '';
  try {
    const payload = await api.searchIcons(term, library.value, 72, controller.signal);
    if (controller.signal.aborted) {
      return;
    }
    icons.value = payload.icons;
    total.value = payload.total;
    failedPreviews.value = {};
  } catch (caught) {
    if (controller.signal.aborted) {
      return;
    }
    icons.value = [];
    total.value = 0;
    error.value = caught instanceof Error ? caught.message : '无法加载在线图标';
  } finally {
    if (activeController === controller) {
      loading.value = false;
    }
  }
}

function markPreviewFailed(id: string): void {
  failedPreviews.value = { ...failedPreviews.value, [id]: true };
}

function selectIcon(icon: IconSearchItem): void {
  emit('select', icon.url);
}

function useSuggestion(term: string): void {
  query.value = term;
  searchInput.value?.focus();
}

function close(): void {
  emit('close');
}

async function cleanupUnused(): Promise<void> {
  if (cleaning.value || loading.value) {
    return;
  }
  if (!window.confirm('将删除未被任何标签或站点标识使用的本地图标，确定继续吗？')) {
    return;
  }
  cleaning.value = true;
  cleanupNotice.value = '';
  try {
    const result = await api.cleanupLocalIcons(props.currentUrl ? [props.currentUrl] : []);
    cleanupNotice.value = result.removed.length
      ? `已清理 ${result.removed.length} 个未使用图标`
      : '没有未使用的本地图标';
    await runSearch();
  } catch (caught) {
    cleanupNotice.value = caught instanceof Error ? caught.message : '清理本地图标失败';
  } finally {
    cleaning.value = false;
  }
}

watch(query, (value) => {
  if (!value.trim() && library.value !== 'local') {
    cancelPending();
    icons.value = [];
    total.value = 0;
    error.value = '';
    return;
  }
  scheduleSearch();
});

watch(library, () => {
  cleanupNotice.value = '';
  if (!query.value.trim() && library.value !== 'local') {
    cancelPending();
    icons.value = [];
    total.value = 0;
    error.value = '';
    return;
  }
  scheduleSearch();
});

watch(
  () => props.open,
  (open) => {
    if (open) {
      query.value = initialSearchQuery();
      library.value = 'all';
      icons.value = [];
      total.value = 0;
      error.value = '';
      cleanupNotice.value = '';
      cleaning.value = false;
      loading.value = false;
      failedPreviews.value = {};
      void nextTick(() => searchInput.value?.focus());
      if (query.value.trim()) {
        scheduleSearch();
      }
    } else {
      cancelPending();
    }
  },
  { immediate: true },
);

onBeforeUnmount(cancelPending);
</script>
