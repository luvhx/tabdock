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
              <h2 id="icon-library-title">在线图标</h2>
              <p class="icon-library-subtitle">搜索 Iconify 收录的开源图标库，选中后直接填入图标 URL</p>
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
              <select v-model="library" class="icon-library-select" aria-label="图标库">
                <option value="all">全部图标库</option>
                <optgroup v-for="group in LIBRARY_GROUPS" :key="group.label" :label="group.label">
                  <option v-for="item in group.items" :key="item.value" :value="item.value">
                    {{ item.label }}
                  </option>
                </optgroup>
              </select>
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
                    <img :src="icon.url" :alt="icon.id" loading="lazy" />
                  </span>
                  <span class="icon-library-name">{{ icon.name }}</span>
                  <span class="icon-library-source">{{ icon.collection }}</span>
                </button>
              </div>
            </template>
            <div v-else class="icon-library-state">
              <Search :size="22" />
              <span>
                {{ query.trim() ? '没有找到匹配的图标，试试其他关键词或图标库。' : '输入关键词开始搜索' }}
              </span>
            </div>
          </div>

          <footer class="modal-footer icon-library-footer">
            <p class="icon-library-note">
              图标来自
              <a href="https://iconify.design/" target="_blank" rel="noopener noreferrer">Iconify</a>
              及其开源图标库，请遵守各自许可。
            </p>
            <button type="button" class="btn btn-secondary" @click="close">取消</button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { AlertTriangle, Loader2, RefreshCw, Search, X } from '@lucide/vue';
import { iconStyle } from '../utils';

interface IconItem {
  id: string;
  prefix: string;
  name: string;
  url: string;
  collection: string;
}

interface IconifySearchResponse {
  icons?: string[];
  total?: number;
  collections?: Record<string, { name?: string }>;
}

interface LibraryGroup {
  label: string;
  items: Array<{ value: string; label: string }>;
}

const LIBRARY_GROUPS: LibraryGroup[] = [
  {
    label: '品牌 Logo',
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
const ALL_PREFIXES = LIBRARY_GROUPS.flatMap((group) => group.items.map((item) => item.value));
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
const icons = ref<IconItem[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref('');
let searchTimer: number | undefined;
let activeController: AbortController | null = null;

function iconUrl(prefix: string, name: string): string {
  return `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
}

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
  if (!term || !props.open) {
    return;
  }
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  loading.value = true;
  error.value = '';
  const params = new URLSearchParams({
    query: term,
    limit: '72',
    prefixes: library.value === 'all' ? ALL_PREFIXES.join(',') : library.value,
  });
  try {
    const response = await fetch(`https://api.iconify.design/search?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = (await response.json()) as IconifySearchResponse;
    if (controller.signal.aborted) {
      return;
    }
    const collections = payload.collections ?? {};
    icons.value = (payload.icons ?? []).map((id) => {
      const separator = id.indexOf(':');
      const prefix = separator >= 0 ? id.slice(0, separator) : '';
      const name = separator >= 0 ? id.slice(separator + 1) : id;
      return {
        id,
        prefix,
        name,
        url: iconUrl(prefix, name),
        collection: collections[prefix]?.name ?? prefix,
      };
    });
    total.value = payload.total ?? icons.value.length;
  } catch (caught) {
    if (controller.signal.aborted) {
      return;
    }
    icons.value = [];
    total.value = 0;
    error.value = caught instanceof Error ? `无法连接在线图标库：${caught.message}` : '无法连接在线图标库';
  } finally {
    if (activeController === controller) {
      loading.value = false;
    }
  }
}

function selectIcon(icon: IconItem): void {
  emit('select', icon.url);
}

function useSuggestion(term: string): void {
  query.value = term;
  searchInput.value?.focus();
}

function close(): void {
  emit('close');
}

watch(query, (value) => {
  if (!value.trim()) {
    cancelPending();
    icons.value = [];
    total.value = 0;
    error.value = '';
    return;
  }
  scheduleSearch();
});

watch(library, () => {
  if (query.value.trim()) {
    scheduleSearch();
  }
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
      loading.value = false;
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
