<template>
  <button
    type="button"
    class="icon-button"
    title="外观与主题"
    aria-label="外观与主题"
    aria-haspopup="dialog"
    :aria-expanded="open"
    @click="open = true"
  >
    <Palette :size="18" />
  </button>

  <Teleport to="body">
    <div v-if="open" class="modal-backdrop" @click.self="close">
      <section
        ref="dialog"
        class="modal-card theme-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-modal-title"
        tabindex="-1"
      >
        <header class="modal-header">
          <div>
            <p class="eyebrow">APPEARANCE</p>
            <h2 id="theme-modal-title">外观与主题</h2>
          </div>
          <button type="button" class="icon-button" title="关闭" aria-label="关闭" @click="close">
            <X :size="19" />
          </button>
        </header>

        <div class="modal-body theme-modal-body">
          <section class="theme-section">
            <div class="theme-section-head">
              <h3>外观</h3>
              <span>跟随系统时会在系统切换时自动更新</span>
            </div>
            <div class="appearance-grid" role="radiogroup" aria-label="外观模式">
              <button
                type="button"
                class="appearance-option"
                :class="{ active: theme.mode === 'auto' }"
                role="radio"
                :aria-checked="theme.mode === 'auto'"
                @click="setMode('auto')"
              >
                <Monitor :size="19" />
                <span class="appearance-label">跟随系统</span>
                <span class="appearance-description">随系统外观自动切换</span>
              </button>
              <button
                type="button"
                class="appearance-option"
                :class="{ active: theme.mode === 'light' }"
                role="radio"
                :aria-checked="theme.mode === 'light'"
                @click="setMode('light')"
              >
                <Sun :size="19" />
                <span class="appearance-label">浅色</span>
                <span class="appearance-description">明亮清爽的外观</span>
              </button>
              <button
                type="button"
                class="appearance-option"
                :class="{ active: theme.mode === 'dark' }"
                role="radio"
                :aria-checked="theme.mode === 'dark'"
                @click="setMode('dark')"
              >
                <Moon :size="19" />
                <span class="appearance-label">深色</span>
                <span class="appearance-description">低亮度、高对比</span>
              </button>
            </div>
          </section>

          <section class="theme-section">
            <div class="theme-section-head">
              <h3>主题色</h3>
              <span>用于按钮、高亮和强调色</span>
            </div>
            <div class="accent-swatches" role="radiogroup" aria-label="主题色">
              <button
                v-for="preset in presets"
                :key="preset.id"
                type="button"
                class="accent-swatch"
                :class="{ active: activePresetId === preset.id }"
                role="radio"
                :aria-checked="activePresetId === preset.id"
                :aria-label="preset.name"
                :title="preset.name"
                @click="setPreset(preset)"
              >
                <span
                  class="accent-swatch-color"
                  :style="{ background: `linear-gradient(135deg, ${preset.accent}, ${preset.accent2})` }"
                >
                  <Check v-if="activePresetId === preset.id" :size="15" />
                </span>
                <span class="accent-swatch-name">{{ preset.name }}</span>
              </button>
            </div>
            <label class="theme-custom-color">
              <span class="theme-custom-label">自定义颜色</span>
              <span class="theme-custom-control">
                <input
                  type="color"
                  :value="theme.accent"
                  aria-label="自定义主题色"
                  @input="handleCustomColor"
                />
                <code>{{ theme.accent.toUpperCase() }}</code>
              </span>
            </label>
          </section>

          <div class="theme-preview">
            <span class="theme-preview-label">实时预览</span>
            <div class="theme-preview-row">
              <button type="button" class="btn btn-primary btn-sm" tabindex="-1">主按钮</button>
              <span class="source-chip is-online">
                <span class="source-chip-dot" aria-hidden="true"></span>
                1Panel 实时
              </span>
              <span class="status-dot up">
                <span class="status-dot-core" aria-hidden="true"></span>
                <span class="status-dot-label">运行正常</span>
              </span>
            </div>
          </div>

          <p class="theme-note">外观与主题色保存在当前浏览器，不会同步到其他设备。</p>
        </div>

        <footer class="modal-footer">
          <button type="button" class="btn btn-secondary" @click="resetTheme">
            <RotateCcw :size="15" />
            恢复默认
          </button>
          <button type="button" class="btn btn-primary" @click="close">完成</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Check, Monitor, Moon, Palette, RotateCcw, Sun, X } from '@lucide/vue';
import { useTheme } from '../theme';

const { theme, presets, setMode, setPreset, setCustomAccent, resetTheme } = useTheme();
const open = ref(false);
const dialog = ref<HTMLElement | null>(null);
let bodyWasLocked = false;
let previousOverflow = '';

const activePresetId = computed(
  () =>
    presets.find(
      (preset) =>
        preset.accent.toLowerCase() === theme.accent.toLowerCase() &&
        preset.accent2.toLowerCase() === theme.accent2.toLowerCase(),
    )?.id ?? null,
);

function lockBody(): void {
  if (bodyWasLocked) {
    return;
  }
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  bodyWasLocked = true;
}

function unlockBody(): void {
  if (!bodyWasLocked) {
    return;
  }
  document.body.style.overflow = previousOverflow;
  bodyWasLocked = false;
}

function close(): void {
  open.value = false;
}

function handleCustomColor(event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  setCustomAccent(value);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && open.value) {
    close();
  }
}

watch(
  open,
  (isOpen) => {
    if (isOpen) {
      lockBody();
      void nextTick(() => dialog.value?.focus());
    } else {
      unlockBody();
    }
  },
  { immediate: true },
);

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  unlockBody();
});
</script>
