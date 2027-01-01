<template>
  <Teleport to="body">
    <Transition name="context-menu">
      <div
        v-if="open"
        ref="menuRef"
        class="tag-context-menu"
        role="menu"
        :aria-label="title ? `${title} 操作` : '标签操作'"
        :style="{ left: `${left}px`, top: `${top}px` }"
        @contextmenu.prevent
        @keydown="handleKeydown"
      >
        <div v-if="title" class="tag-context-menu-title">{{ title }}</div>
        <template v-for="item in items" :key="item.id">
          <div v-if="item.separatorBefore" class="tag-context-menu-separator" role="separator"></div>
          <button
            type="button"
            class="tag-context-menu-item"
            :class="{ 'tag-context-menu-item--danger': item.danger }"
            :disabled="item.disabled"
            role="menuitem"
            @click="selectItem(item)"
          >
            <component :is="item.icon" v-if="item.icon" :size="16" />
            <span>{{ item.label }}</span>
          </button>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import type { ContextMenuItem, TagMenuAction } from '../types';

const props = withDefaults(
  defineProps<{
    open: boolean;
    x?: number;
    y?: number;
    title?: string;
    items?: ContextMenuItem[];
  }>(),
  {
    x: 0,
    y: 0,
    title: '',
    items: () => [],
  },
);

const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'select', action: TagMenuAction): void;
}>();

const menuRef = ref<HTMLElement | null>(null);
const left = ref(0);
const top = ref(0);
const viewportMargin = 8;

function close(): void {
  emit('close');
}

function clampPosition(): void {
  const menu = menuRef.value;
  if (!menu) {
    return;
  }
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  left.value = Math.max(
    viewportMargin,
    Math.min(props.x, window.innerWidth - width - viewportMargin),
  );
  top.value = Math.max(
    viewportMargin,
    Math.min(props.y, window.innerHeight - height - viewportMargin),
  );
}

function focusFirstItem(): void {
  const menu = menuRef.value;
  if (!menu) {
    return;
  }
  const first = menu.querySelector<HTMLButtonElement>('.tag-context-menu-item:not(:disabled)');
  first?.focus();
}

function onOutsidePointerDown(event: PointerEvent): void {
  if (menuRef.value && !menuRef.value.contains(event.target as Node)) {
    close();
  }
}

function onWindowResize(): void {
  close();
}

function onWindowScroll(): void {
  close();
}

function addListeners(): void {
  removeListeners();
  window.addEventListener('pointerdown', onOutsidePointerDown, true);
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('scroll', onWindowScroll, true);
}

function removeListeners(): void {
  window.removeEventListener('pointerdown', onOutsidePointerDown, true);
  window.removeEventListener('resize', onWindowResize);
  window.removeEventListener('scroll', onWindowScroll, true);
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
    return;
  }
  if (event.key === 'Tab') {
    return;
  }
  const items = Array.from(
    menuRef.value?.querySelectorAll<HTMLButtonElement>('.tag-context-menu-item:not(:disabled)') ?? [],
  );
  if (!items.length) {
    return;
  }
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex =
      currentIndex === -1
        ? step > 0
          ? 0
          : items.length - 1
        : (currentIndex + step + items.length) % items.length;
    items[nextIndex]?.focus();
    return;
  }
  if (event.key === 'Home') {
    event.preventDefault();
    items[0]?.focus();
  } else if (event.key === 'End') {
    event.preventDefault();
    items[items.length - 1]?.focus();
  }
}

function selectItem(item: ContextMenuItem): void {
  if (item.disabled) {
    return;
  }
  emit('select', item.id);
  close();
}

watch(
  () => [props.open, props.x, props.y] as const,
  async ([open]) => {
    if (!open) {
      removeListeners();
      return;
    }
    left.value = props.x;
    top.value = props.y;
    addListeners();
    await nextTick();
    clampPosition();
    focusFirstItem();
  },
  { immediate: true },
);

watch(
  () => props.items,
  async () => {
    if (!props.open) {
      return;
    }
    await nextTick();
    clampPosition();
    focusFirstItem();
  },
  { deep: true },
);
</script>
