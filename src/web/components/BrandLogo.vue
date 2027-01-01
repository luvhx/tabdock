<template>
  <img
    class="brand-logo"
    :src="currentSrc"
    alt=""
    draggable="false"
    decoding="async"
    @error="handleError"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { DEFAULT_LOGO_URL, useBranding } from '../branding';

const { branding } = useBranding();
const failed = ref(false);
const currentSrc = computed(() => (failed.value ? DEFAULT_LOGO_URL : branding.logoUrl));

function handleError(): void {
  failed.value = true;
}

watch(
  () => branding.logoUrl,
  () => {
    failed.value = false;
  },
);
</script>
