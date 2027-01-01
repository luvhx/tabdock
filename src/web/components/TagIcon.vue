<template>
  <span
    class="tag-icon"
    :class="showImage ? 'tag-icon--image' : 'tag-icon--fallback'"
    :style="containerStyle"
    aria-hidden="true"
  >
    <img
      v-if="showImage"
      :src="imageSrc"
      :alt="name"
      draggable="false"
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
const containerStyle = computed(() =>
  showImage.value
    ? { width: `${props.size}px`, height: `${props.size}px` }
    : { width: `${props.size}px`, height: `${props.size}px`, ...iconStyle(props.name) },
);

watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
</script>
