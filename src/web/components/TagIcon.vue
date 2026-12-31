<template>
  <span
    class="tag-icon"
    :style="{ width: `${size}px`, height: `${size}px`, background: iconGradient(name) }"
    aria-hidden="true"
  >
    <img
      v-if="src && !failed"
      :src="src"
      :alt="name"
      loading="lazy"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <span v-else class="tag-icon-fallback" :style="{ fontSize: `${Math.round(size * 0.42)}px` }">
      {{ initial }}
    </span>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { iconGradient, initialForName } from '../utils';

const props = withDefaults(
  defineProps<{
    src?: string;
    name: string;
    size?: number;
  }>(),
  { src: '', size: 34 },
);

const failed = ref(false);
const initial = computed(() => initialForName(props.name));

watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
</script>
