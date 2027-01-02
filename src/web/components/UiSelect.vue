<template>
  <button
    ref="trigger"
    type="button"
    class="ui-select"
    :class="{ 'is-open': open }"
    :disabled="disabled"
    role="combobox"
    aria-haspopup="listbox"
    :aria-expanded="open"
    :aria-controls="menuId"
    :aria-label="ariaLabel"
    v-bind="$attrs"
    @click="toggle"
    @keydown="handleKeydown"
  >
    <span class="ui-select-value">{{ selectedLabel }}</span>
    <ChevronDown :size="16" class="ui-select-chevron" aria-hidden="true" />
  </button>

  <Teleport to="body">
    <Transition name="ui-select-pop">
      <div
        v-if="open"
        :id="menuId"
        ref="menuRef"
        class="ui-select-menu"
        role="listbox"
        :style="menuStyle"
        :aria-label="ariaLabel"
        @pointerdown.stop
      >
        <button
          v-for="(option, index) in options"
          :key="String(option.value)"
          type="button"
          class="ui-select-option"
          :class="{
            'is-active': index === activeIndex,
            'is-selected': option.value === modelValue,
          }"
          role="option"
          :aria-selected="option.value === modelValue"
          @mouseenter="activeIndex = index"
          @click="choose(option)"
        >
          <span>{{ option.label }}</span>
          <Check v-if="option.value === modelValue" :size="14" aria-hidden="true" />
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts" generic="T extends string | null">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { Check, ChevronDown } from '@lucide/vue';
import type { SelectOption } from '../types';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    modelValue: T;
    options: SelectOption<T>[];
    ariaLabel?: string;
    disabled?: boolean;
  }>(),
  { ariaLabel: '', disabled: false },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: T): void;
}>();

const open = ref(false);
const activeIndex = ref(0);
const trigger = ref<HTMLButtonElement | null>(null);
const menuRef = ref<HTMLElement | null>(null);
const menuStyle = ref<Record<string, string>>({});
const menuId = `ui-select-${Math.random().toString(36).slice(2, 10)}`;

const selectedIndex = computed(() => props.options.findIndex((option) => option.value === props.modelValue));
const selectedLabel = computed(
  () => props.options[selectedIndex.value]?.label ?? props.options[0]?.label ?? '',
);

function updatePosition(): void {
  const rect = trigger.value?.getBoundingClientRect();
  if (!rect) {
    return;
  }
  const width = Math.max(rect.width, 150);
  const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const spaceAbove = rect.top - 8;
  const below = spaceBelow >= 180 || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(320, Math.max(140, below ? spaceBelow : spaceAbove));
  menuStyle.value = below
    ? { top: `${rect.bottom + 6}px`, left: `${left}px`, width: `${width}px`, maxHeight: `${maxHeight}px` }
    : {
        bottom: `${window.innerHeight - rect.top + 6}px`,
        left: `${left}px`,
        width: `${width}px`,
        maxHeight: `${maxHeight}px`,
      };
}

function addListeners(): void {
  window.addEventListener('pointerdown', handleGlobalPointerDown, true);
  window.addEventListener('scroll', handleGlobalScroll, true);
  window.addEventListener('resize', handleGlobalResize);
}

function removeListeners(): void {
  window.removeEventListener('pointerdown', handleGlobalPointerDown, true);
  window.removeEventListener('scroll', handleGlobalScroll, true);
  window.removeEventListener('resize', handleGlobalResize);
}

function handleGlobalPointerDown(event: PointerEvent): void {
  const target = event.target as Node | null;
  if (trigger.value?.contains(target) || menuRef.value?.contains(target)) {
    return;
  }
  close();
}

function handleGlobalScroll(event: Event): void {
  const target = event.target as Node | null;
  if (menuRef.value?.contains(target)) {
    return;
  }
  close();
}

function handleGlobalResize(): void {
  updatePosition();
}

function openMenu(): void {
  if (props.disabled || open.value) {
    return;
  }
  activeIndex.value = selectedIndex.value >= 0 ? selectedIndex.value : 0;
  updatePosition();
  open.value = true;
  addListeners();
}

function close(): void {
  if (!open.value) {
    return;
  }
  open.value = false;
  removeListeners();
}

function toggle(): void {
  if (open.value) {
    close();
  } else {
    openMenu();
  }
}

function choose(option: SelectOption<T>): void {
  emit('update:modelValue', option.value);
  close();
  void nextTick(() => trigger.value?.focus());
}

function moveActive(delta: number): void {
  if (!props.options.length) {
    return;
  }
  activeIndex.value =
    (activeIndex.value + delta + props.options.length) % props.options.length;
  void nextTick(() => {
    const items = menuRef.value?.querySelectorAll<HTMLElement>('.ui-select-option');
    items?.[activeIndex.value]?.scrollIntoView({ block: 'nearest' });
  });
}

function handleKeydown(event: KeyboardEvent): void {
  if (props.disabled) {
    return;
  }
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openMenu();
    }
    return;
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    moveActive(1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    moveActive(-1);
  } else if (event.key === 'Home') {
    event.preventDefault();
    activeIndex.value = 0;
  } else if (event.key === 'End') {
    event.preventDefault();
    activeIndex.value = Math.max(0, props.options.length - 1);
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    const option = props.options[activeIndex.value];
    if (option) {
      choose(option);
    }
  } else if (event.key === 'Escape') {
    event.preventDefault();
    close();
    trigger.value?.focus();
  } else if (event.key === 'Tab') {
    close();
  }
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) {
      close();
    }
  },
);

watch(
  () => props.options,
  () => {
    if (open.value) {
      activeIndex.value = Math.min(activeIndex.value, Math.max(0, props.options.length - 1));
    }
  },
  { deep: true },
);

onBeforeUnmount(() => {
  removeListeners();
});
</script>
