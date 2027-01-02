<template>
  <section
    class="floating-window"
    :style="windowStyle"
    role="dialog"
    :aria-label="`${tag.name} 悬浮窗口`"
    @pointerdown="emit('focus')"
  >
    <header class="floating-window-bar" @pointerdown="startMove">
      <TagIcon :src="tag.iconUrl" :name="tag.name" :size="22" />
      <strong class="floating-window-title" :title="tag.name">{{ tag.name }}</strong>
      <div class="floating-window-actions" @pointerdown.stop="emit('focus')">
        <button
          type="button"
          class="floating-window-action"
          title="最小化到顶栏"
          aria-label="最小化悬浮窗"
          @click="emit('minimize')"
        >
          <Minus :size="15" />
        </button>
        <button
          type="button"
          class="floating-window-action"
          title="刷新"
          aria-label="刷新悬浮窗"
          @click="reloadWindow"
        >
          <RefreshCw :size="15" />
        </button>
        <a
          class="floating-window-action"
          :href="activeUrl"
          target="_blank"
          rel="noopener noreferrer"
          title="在新窗口打开"
          aria-label="在新窗口打开"
        >
          <ExternalLink :size="15" />
        </a>
        <button
          type="button"
          class="floating-window-action"
          title="关闭"
          aria-label="关闭悬浮窗"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
      </div>
    </header>
    <div class="floating-window-body">
      <TagFrame
        :tag="tag"
        :line-mode="lineMode"
        :reload-signal="windowReloadSignal"
        active
      />
      <div
        v-if="!active"
        class="floating-window-focus-shield"
        title="点击置顶窗口"
        aria-hidden="true"
        @pointerdown.stop
        @click.stop="emit('focus')"
      ></div>
    </div>
    <button
      type="button"
      class="floating-window-resize"
      title="拖动调整大小"
      aria-label="调整悬浮窗大小"
      @pointerdown.stop="startResize"
    ></button>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ExternalLink, Minus, RefreshCw, X } from '@lucide/vue';
import type { LineMode, Tag } from '../types';
import { currentTagUrl } from '../utils';
import TagFrame from './TagFrame.vue';
import TagIcon from './TagIcon.vue';

const props = withDefaults(
  defineProps<{
    tag: Tag;
    lineMode: LineMode;
    initialX: number;
    initialY: number;
    initialWidth: number;
    initialHeight: number;
    zIndex: number;
    active?: boolean;
  }>(),
  { active: true },
);

const emit = defineEmits<{
  (event: 'focus'): void;
  (event: 'close'): void;
  (event: 'minimize'): void;
}>();

const MARGIN = 8;
const MIN_WIDTH = 280;
const MIN_HEIGHT = 220;

const x = ref(props.initialX);
const y = ref(props.initialY);
const width = ref(props.initialWidth);
const height = ref(props.initialHeight);
const windowReloadSignal = ref(0);

const activeUrl = computed(() => currentTagUrl(props.tag, props.lineMode));
const windowStyle = computed(() => ({
  left: `${x.value}px`,
  top: `${y.value}px`,
  width: `${width.value}px`,
  height: `${height.value}px`,
  zIndex: props.zIndex,
}));

interface DragStart {
  pointerId: number;
  clientX: number;
  clientY: number;
  startX: number;
  startY: number;
  source: HTMLElement;
}

let moveState: DragStart | null = null;
let resizeState: (DragStart & { startWidth: number; startHeight: number }) | null = null;

function clampWindow(): void {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const maxWidth = Math.max(MIN_WIDTH, viewportWidth - MARGIN * 2);
  const maxHeight = Math.max(MIN_HEIGHT, viewportHeight - MARGIN * 2);
  width.value = Math.min(Math.max(MIN_WIDTH, width.value), maxWidth);
  height.value = Math.min(Math.max(MIN_HEIGHT, height.value), maxHeight);
  x.value = Math.min(Math.max(MARGIN, x.value), Math.max(MARGIN, viewportWidth - width.value - MARGIN));
  y.value = Math.min(Math.max(MARGIN, y.value), Math.max(MARGIN, viewportHeight - height.value - MARGIN));
}

function capturePointer(source: HTMLElement, pointerId: number): void {
  try {
    source.setPointerCapture(pointerId);
  } catch {
    // Pointer capture is best-effort; window listeners still track the pointer.
  }
}

function releasePointer(source: HTMLElement, pointerId: number): void {
  try {
    if (source.hasPointerCapture(pointerId)) {
      source.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore pointer capture cleanup failures.
  }
}

function removeMoveListeners(): void {
  window.removeEventListener('pointermove', handleMove);
  window.removeEventListener('pointerup', endMove);
  window.removeEventListener('pointercancel', endMove);
}

function removeResizeListeners(): void {
  window.removeEventListener('pointermove', handleResize);
  window.removeEventListener('pointerup', endResize);
  window.removeEventListener('pointercancel', endResize);
}

function startMove(event: PointerEvent): void {
  if (event.button !== 0) {
    return;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a')) {
    return;
  }
  moveState = {
    pointerId: event.pointerId,
    clientX: event.clientX,
    clientY: event.clientY,
    startX: x.value,
    startY: y.value,
    source: event.currentTarget as HTMLElement,
  };
  capturePointer(moveState.source, event.pointerId);
  emit('focus');
  event.preventDefault();
  window.addEventListener('pointermove', handleMove);
  window.addEventListener('pointerup', endMove);
  window.addEventListener('pointercancel', endMove);
}

function handleMove(event: PointerEvent): void {
  if (!moveState || event.pointerId !== moveState.pointerId) {
    return;
  }
  event.preventDefault();
  x.value = moveState.startX + event.clientX - moveState.clientX;
  y.value = moveState.startY + event.clientY - moveState.clientY;
  clampWindow();
}

function endMove(event: PointerEvent): void {
  if (!moveState || event.pointerId !== moveState.pointerId) {
    return;
  }
  releasePointer(moveState.source, moveState.pointerId);
  moveState = null;
  removeMoveListeners();
}

function startResize(event: PointerEvent): void {
  if (event.button !== 0) {
    return;
  }
  resizeState = {
    pointerId: event.pointerId,
    clientX: event.clientX,
    clientY: event.clientY,
    startX: x.value,
    startY: y.value,
    startWidth: width.value,
    startHeight: height.value,
    source: event.currentTarget as HTMLElement,
  };
  capturePointer(resizeState.source, event.pointerId);
  emit('focus');
  event.preventDefault();
  window.addEventListener('pointermove', handleResize);
  window.addEventListener('pointerup', endResize);
  window.addEventListener('pointercancel', endResize);
}

function handleResize(event: PointerEvent): void {
  if (!resizeState || event.pointerId !== resizeState.pointerId) {
    return;
  }
  event.preventDefault();
  width.value = resizeState.startWidth + event.clientX - resizeState.clientX;
  height.value = resizeState.startHeight + event.clientY - resizeState.clientY;
  clampWindow();
}

function endResize(event: PointerEvent): void {
  if (!resizeState || event.pointerId !== resizeState.pointerId) {
    return;
  }
  releasePointer(resizeState.source, resizeState.pointerId);
  resizeState = null;
  removeResizeListeners();
}

function cleanupGestures(): void {
  if (moveState) {
    releasePointer(moveState.source, moveState.pointerId);
    moveState = null;
  }
  if (resizeState) {
    releasePointer(resizeState.source, resizeState.pointerId);
    resizeState = null;
  }
  removeMoveListeners();
  removeResizeListeners();
}

function reloadWindow(): void {
  windowReloadSignal.value += 1;
}

function handleViewportResize(): void {
  clampWindow();
}

onMounted(() => {
  clampWindow();
  window.addEventListener('resize', handleViewportResize);
});

onBeforeUnmount(() => {
  cleanupGestures();
  window.removeEventListener('resize', handleViewportResize);
});
</script>
