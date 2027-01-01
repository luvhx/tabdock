<template>
  <Teleport to="body">
    <div class="toast-stack" aria-live="polite" aria-atomic="false">
      <TransitionGroup name="toast">
        <div
          v-for="item in toastMessages"
          :key="item.id"
          class="toast-item"
          :class="`toast-item--${item.tone}`"
          role="status"
        >
          {{ item.message }}
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { toastMessages } from '../toast';
</script>
