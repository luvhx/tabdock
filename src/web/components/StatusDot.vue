<template>
  <span
    v-if="visible"
    class="status-dot"
    :class="effectiveState"
    :title="tooltip"
    :aria-label="tooltip"
  >
    <span class="status-dot-core" aria-hidden="true"></span>
    <span v-if="showLabel" class="status-dot-label">{{ labelText }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { TagStatus, TagStatusState } from '../types';
import { statusLabel } from '../utils';

const props = withDefaults(
  defineProps<{
    state?: TagStatusState;
    label?: string;
    detail?: string;
    showLabel?: boolean;
    status?: TagStatus;
  }>(),
  { state: 'none', label: '', detail: '', showLabel: false, status: undefined },
);

const effectiveState = computed<TagStatusState>(() => props.status?.state ?? props.state);
const visible = computed(() => effectiveState.value !== 'none');
const labelText = computed(() => props.status?.label || props.label || statusLabel(effectiveState.value));
const tooltip = computed(() => {
  const detail = props.status?.detail || props.detail;
  return detail ? `${labelText.value}：${detail}` : labelText.value;
});
</script>
