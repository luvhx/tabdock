<template>
  <span
    class="tag-icon"
    :class="{ 'tag-icon--fallback': !showImage }"
    :style="{ width: `${size}px`, height: `${size}px`, ...iconStyle(name) }"
    aria-hidden="true"
  >
    <img
      v-if="showImage"
      :src="imageSrc"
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
import { iconStyle, initialForName, proxiedIconUrl } from '../utils';

const props = withDefaults(
  defineProps<{
    src?: string;
    name: string;
    size?: number;
  }>(),
  { src: '', size: 34 },
);

const failed = ref(false);
const showImage = computed(() => Boolean(props.src && !failed.value));
const imageSrc = computed(() => proxiedIconUrl(props.src));
const initial = computed(() => initialForName(props.name));

watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
</script>
