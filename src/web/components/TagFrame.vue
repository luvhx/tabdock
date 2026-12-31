<template>
  <section class="tag-frame" aria-label="标签页面">
    <div class="frame-wrap" :aria-busy="loading">
      <iframe
        :key="reloadKey"
        :src="activeUrl"
        :title="`${tag.name} 页面`"
        class="content-frame"
        allow="fullscreen; autoplay; clipboard-read; clipboard-write"
        @load="handleLoad"
      ></iframe>

      <div v-if="loading" class="frame-overlay" aria-live="polite">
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
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ExternalLink, Loader2 } from '@lucide/vue';
import type { LineMode, Tag } from '../types';
import { currentTagUrl } from '../utils';

const props = withDefaults(
  defineProps<{
    tag: Tag;
    lineMode: LineMode;
    reloadSignal?: number;
  }>(),
  { reloadSignal: 0 },
);

const loading = ref(true);
const slow = ref(false);
const reloadKey = ref(0);
let slowTimer: number | undefined;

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

watch(activeUrl, beginLoading, { immediate: true });
watch(
  () => props.reloadSignal,
  () => {
    reload();
  },
);

onBeforeUnmount(clearSlowTimer);
</script>
