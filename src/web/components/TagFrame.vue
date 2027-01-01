<template>
  <section class="tag-frame" aria-label="标签页面">
    <div class="frame-wrap" :aria-busy="loading">
      <iframe
        :key="reloadKey"
        :src="activeUrl"
        :title="`${tag.name} 页面`"
        class="content-frame"
        :class="{ 'content-frame--blocked': embedBlocked }"
        allow="fullscreen; autoplay; clipboard-read; clipboard-write"
        @load="handleLoad"
      ></iframe>

      <div v-if="loading && !embedBlocked" class="frame-overlay" aria-live="polite">
        <Loader2 :size="26" class="spin" aria-hidden="true" />
        <span>{{ slow ? '页面加载较慢，可尝试在新窗口打开' : '正在加载页面…' }}</span>
        <a
          v-if="slow"
          class="btn btn-secondary btn-sm"
          :href="activeUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink :size="15" />
          在新窗口打开
        </a>
      </div>

      <div v-if="embedBlocked" class="frame-blocked" role="alert">
        <span class="frame-blocked-icon" aria-hidden="true">
          <ShieldAlert :size="30" />
        </span>
        <strong>该页面禁止在面板内嵌入显示</strong>
        <p>
          目标站点返回了禁止 iframe 嵌入的安全策略。
          <span v-if="embedReason" class="frame-blocked-reason">{{ embedReason }}</span>
        </p>
        <div class="frame-blocked-actions">
          <a
            class="btn btn-primary btn-sm"
            :href="activeUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink :size="15" />
            在新窗口打开
          </a>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="checkingEmbed"
            @click="checkEmbedding(true)"
          >
            <Loader2 v-if="checkingEmbed" :size="15" class="spin" />
            <RefreshCw v-else :size="15" />
            重新检测
          </button>
        </div>
        <span class="frame-blocked-hint">
          需要在目标站点的 Nginx 反向代理中移除 X-Frame-Options，或修改 CSP 的
          frame-ancestors 后重新检测。
        </span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ExternalLink, Loader2, RefreshCw, ShieldAlert } from '@lucide/vue';
import { api } from '../api';
import type { LineMode, Tag } from '../types';
import { currentTagUrl } from '../utils';

const props = withDefaults(
  defineProps<{
    tag: Tag;
    lineMode: LineMode;
    reloadSignal?: number;
    active?: boolean;
  }>(),
  { reloadSignal: 0, active: false },
);

const loading = ref(true);
const slow = ref(false);
const embedBlocked = ref(false);
const embedReason = ref('');
const checkingEmbed = ref(false);
const reloadKey = ref(0);
let slowTimer: number | undefined;
let embedCheckToken = 0;

const activeUrl = computed(() => currentTagUrl(props.tag, props.lineMode));

function clearSlowTimer(): void {
  if (slowTimer !== undefined) {
    window.clearTimeout(slowTimer);
    slowTimer = undefined;
  }
}

function beginLoading(): void {
  loading.value = true;
  slow.value = false;
  clearSlowTimer();
  slowTimer = window.setTimeout(() => {
    if (loading.value) {
      slow.value = true;
    }
  }, 15000);
}

function handleLoad(): void {
  loading.value = false;
  slow.value = false;
  clearSlowTimer();
}

function reload(): void {
  reloadKey.value += 1;
  beginLoading();
}

async function checkEmbedding(force = false): Promise<void> {
  if (!props.active) {
    return;
  }
  const token = ++embedCheckToken;
  checkingEmbed.value = true;
  try {
    const result = await api.checkFrameEmbedding(props.tag.id, window.location.origin, force);
    if (token !== embedCheckToken) {
      return;
    }
    const wasBlocked = embedBlocked.value;
    embedBlocked.value = result.blocked;
    embedReason.value = result.reason;
    if (wasBlocked && !result.blocked) {
      reload();
    }
  } catch {
    // A failed probe should not replace the iframe with a false error state.
  } finally {
    if (token === embedCheckToken) {
      checkingEmbed.value = false;
    }
  }
}

watch(activeUrl, beginLoading, { immediate: true });
watch(
  [() => props.active, activeUrl],
  ([active]) => {
    if (active) {
      void checkEmbedding();
    } else {
      embedCheckToken += 1;
      checkingEmbed.value = false;
    }
  },
  { immediate: true },
);
watch(
  () => props.reloadSignal,
  () => {
    reload();
  },
);

onBeforeUnmount(clearSlowTimer);
</script>
