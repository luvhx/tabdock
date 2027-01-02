<template>
  <section class="status-history" aria-labelledby="status-history-title">
    <div class="status-history-head">
      <div>
        <h3 id="status-history-title">状态历史</h3>
        <span>最近 24 小时 · 每分钟采样</span>
      </div>
      <span class="status-history-count">{{ samples.length }} 个采样</span>
    </div>

    <div v-if="error" class="history-empty history-empty--error" role="alert">
      <AlertTriangle :size="18" />
      <span>{{ error }}</span>
    </div>
    <div v-else-if="samples.length < 2" class="history-empty">
      <Clock3 :size="18" />
      <span>正在收集历史数据，至少需要等待约两分钟</span>
    </div>
    <div v-else class="history-grid">
      <article v-for="metric in metrics" :key="metric.id" class="history-card">
        <div class="history-card-head">
          <span>{{ metric.label }}</span>
          <strong>{{ metric.value }}</strong>
        </div>
        <svg
          class="history-chart"
          viewBox="0 0 140 34"
          preserveAspectRatio="none"
          role="img"
          :aria-label="`${metric.label} 历史曲线`"
        >
          <polyline
            :points="metric.points"
            fill="none"
            :stroke="metric.color"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <div class="history-card-foot">
          <span>最低 {{ metric.min }}</span>
          <span>最高 {{ metric.max }}</span>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { AlertTriangle, Clock3 } from '@lucide/vue';
import { api, ApiError } from '../api';
import type { StatusHistorySample } from '../types';

const samples = ref<StatusHistorySample[]>([]);
const error = ref('');
let timer: number | undefined;

function errorMessage(caught: unknown): string {
  if (caught instanceof ApiError) {
    return caught.message;
  }
  return caught instanceof Error ? caught.message : '无法读取状态历史';
}

async function load(): Promise<void> {
  try {
    const response = await api.getStatusHistory();
    samples.value = response.samples;
    error.value = '';
  } catch (caught) {
    if (!samples.value.length) {
      error.value = errorMessage(caught);
    }
  }
}

function sparkline(values: number[], max: number): string {
  if (!values.length) {
    return '';
  }
  const safeMax = max > 0 ? max : 1;
  const width = 140;
  const height = 34;
  return values
    .map((value, index) => {
      const x = values.length === 1 ? 0 : (index / (values.length - 1)) * width;
      const y = height - (Math.max(0, Math.min(value, safeMax)) / safeMax) * height;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

function fixedMetric(id: string, label: string, values: number[], color: string, format: (value: number) => string, max = 100) {
  const latest = values.at(-1);
  const minimum = values.length ? Math.min(...values) : 0;
  const maximum = values.length ? Math.max(...values) : 0;
  return {
    id,
    label,
    color,
    value: latest === undefined ? '—' : format(latest),
    min: format(minimum),
    max: format(maximum),
    points: sparkline(values, max),
  };
}

const metrics = computed(() => {
  const cpu = samples.value.map((sample) => sample.cpuPercent);
  const memory = samples.value.map((sample) => sample.memoryUsedPercent);
  const load = samples.value.map((sample) => sample.load1);
  const loadMax = Math.max(1, ...load);
  const percent = (value: number) => `${value.toFixed(1)}%`;
  return [
    fixedMetric('cpu', 'CPU 使用率', cpu, 'var(--accent)', percent, 100),
    fixedMetric('memory', '内存使用率', memory, 'var(--accent-2)', percent, 100),
    fixedMetric('load', '1 分钟负载', load, 'var(--success)', (value) => value.toFixed(2), loadMax),
  ];
});

onMounted(() => {
  void load();
  timer = window.setInterval(() => void load(), 60_000);
});

onBeforeUnmount(() => {
  if (timer !== undefined) {
    window.clearInterval(timer);
  }
});

</script>
