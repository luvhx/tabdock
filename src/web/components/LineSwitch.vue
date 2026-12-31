<template>
  <div class="line-switch" role="group" aria-label="线路切换">
    <span class="line-switch-label">线路</span>
    <div class="line-switch-buttons">
      <button
        type="button"
        :class="{ active: modelValue === 'primary' }"
        :aria-pressed="modelValue === 'primary'"
        :disabled="disabled"
        @click="select('primary')"
      >
        <span class="line-switch-full">主线路</span>
        <span class="line-switch-compact">主</span>
      </button>
      <button
        type="button"
        :class="{ active: modelValue === 'backup' }"
        :aria-pressed="modelValue === 'backup'"
        :disabled="disabled"
        @click="select('backup')"
      >
        <span class="line-switch-full">备用线路</span>
        <span class="line-switch-compact">备</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { LineMode } from '../types';

const props = withDefaults(
  defineProps<{
    modelValue: LineMode;
    disabled?: boolean;
  }>(),
  { disabled: false },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: LineMode): void;
}>();

function select(mode: LineMode): void {
  if (!props.disabled && mode !== props.modelValue) {
    emit('update:modelValue', mode);
  }
}
</script>
