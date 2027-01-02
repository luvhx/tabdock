<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open && tag" class="modal-backdrop" @click.self="emit('close')">
        <section
          class="modal-card status-history-modal"
          role="dialog"
          aria-modal="true"
          :aria-label="`${tag.name} 状态历史`"
        >
          <header class="modal-header">
            <div>
              <h2>状态历史</h2>
              <span class="status-history-subtitle">{{ tag.name }} · 最近 24 小时</span>
            </div>
            <button type="button" class="icon-button" title="关闭" aria-label="关闭状态历史" @click="emit('close')">
              <X :size="19" />
            </button>
          </header>
          <div class="modal-body status-history-body">
            <div v-if="loading" class="page-loading">
              <Loader2 :size="24" class="spin" />
              <span>正在读取状态历史…</span>
            </div>
            <div v-else-if="error" class="notice notice-danger" role="alert">
              <AlertTriangle :size="18" />
              <div>
                <strong>无法读取状态历史</strong>
                <span>{{ error }}</span>
              </div>
            </div>
            <template v-else-if="history">
              <div class="history-summary-grid">
                <article class="history-summary-card">
                  <span>可用率</span>
                  <strong>{{ history.summary.uptimePercent === null ? '—' : `${history.summary.uptimePercent.toFixed(1)}%` }}</strong>
                  <small>观察时长 {{ formatDuration(history.summary.observedMs) }}</small>
                </article>
                <article class="history-summary-card">
                  <span>异常时长</span>
                  <strong>{{ formatDuration(history.summary.warnMs + history.summary.downMs) }}</strong>
                  <small>警告 {{ formatDuration(history.summary.warnMs) }} · 不可用 {{ formatDuration(history.summary.downMs) }}</small>
                </article>
                <article class="history-summary-card">
                  <span>最近异常</span>
                  <strong>
                    {{ history.summary.lastIncident ? formatTimestamp(new Date(history.summary.lastIncident.at).toISOString()) : '无记录' }}
                  </strong>
                  <small v-if="history.summary.lastIncident">
                    {{ stateLabel(history.summary.lastIncident.state) }} ·
                    {{ history.summary.lastIncident.ongoing ? '持续中' : formatDuration(history.summary.lastIncident.durationMs) }}
                  </small>
                  <small v-else>最近 24 小时未记录到异常</small>
                </article>
              </div>
              <div v-if="history.entries.length" class="history-timeline">
                <div v-for="entry in [...history.entries].reverse()" :key="`${entry.at}-${entry.state}`" class="history-timeline-item">
                  <span class="history-state-dot" :class="`state-${entry.state}`" aria-hidden="true"></span>
                  <div class="history-timeline-copy">
                    <strong>{{ stateLabel(entry.state) }} · {{ entry.label }}</strong>
                    <small>{{ formatTimestamp(new Date(entry.at).toISOString()) }}</small>
                    <p v-if="entry.detail">{{ entry.detail }}</p>
                  </div>
                </div>
              </div>
              <div v-else class="history-empty">
                <Clock3 :size="18" />
                <span>还没有足够的状态记录</span>
              </div>
            </template>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { AlertTriangle, Clock3, Loader2, X } from '@lucide/vue';
import { api, ApiError } from '../api';
import type { Tag, TagHistoryResponse, TagStatusState } from '../types';
import { formatTimestamp } from '../utils';

const props = defineProps<{
  open: boolean;
  tag: Tag | null;
}>();

const emit = defineEmits<{
  (event: 'close'): void;
}>();

const loading = ref(false);
const error = ref('');
const history = ref<TagHistoryResponse | null>(null);
let loadToken = 0;

function stateLabel(state: TagStatusState): string {
  if (state === 'up') return '可访问';
  if (state === 'warn') return '异常';
  if (state === 'down') return '不可用';
  if (state === 'none') return '未启用';
  return '未知';
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 分钟';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes ? `${hours} 小时 ${restMinutes} 分钟` : `${hours} 小时`;
}

function errorMessage(caught: unknown): string {
  if (caught instanceof ApiError) return caught.message;
  return caught instanceof Error ? caught.message : '读取状态历史失败';
}

async function load(): Promise<void> {
  if (!props.open || !props.tag) {
    return;
  }
  const token = ++loadToken;
  loading.value = true;
  error.value = '';
  history.value = null;
  try {
    const response = await api.getTagStatusHistory(props.tag.id);
    if (token === loadToken) {
      history.value = response;
    }
  } catch (caught) {
    if (token === loadToken) {
      error.value = errorMessage(caught);
    }
  } finally {
    if (token === loadToken) {
      loading.value = false;
    }
  }
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) {
    emit('close');
  }
}

watch(
  () => [props.open, props.tag?.id] as const,
  ([open]) => {
    if (open) {
      void load();
      window.addEventListener('keydown', handleKeydown);
    } else {
      loadToken += 1;
      window.removeEventListener('keydown', handleKeydown);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  loadToken += 1;
  window.removeEventListener('keydown', handleKeydown);
});
</script>
