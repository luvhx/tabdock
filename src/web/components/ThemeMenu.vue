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
    <Transition name="modal">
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
              </button>
            </div>
            <div class="theme-switch-row">
              <span class="theme-switch-label">毛玻璃</span>
              <button
                type="button"
                class="theme-switch"
                :class="{ active: theme.glass }"
                role="switch"
                :aria-checked="theme.glass"
                aria-label="毛玻璃"
                @click="setGlass(!theme.glass)"
              >
                <span class="theme-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>
          </section>

          <section class="theme-section">
            <div class="theme-section-head">
              <h3>主题色</h3>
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

          <section class="theme-section">
            <div class="theme-section-head">
              <h3>悬浮窗口</h3>
            </div>
            <div class="theme-switch-row">
              <span class="theme-switch-label">记住悬浮窗口</span>
              <button
                type="button"
                class="theme-switch"
                :class="{ active: persistFloatingWindows }"
                role="switch"
                :aria-checked="persistFloatingWindows"
                aria-label="记住悬浮窗口"
                @click="togglePersistFloatingWindows"
              >
                <span class="theme-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>
            <p class="branding-hint">刷新页面后恢复已打开的悬浮窗口位置和大小；关闭后刷新即关闭。</p>
          </section>

          <section v-if="backgroundEditable" class="theme-section">
            <div class="theme-section-head">
              <h3>背景图片</h3>
            </div>
            <form class="background-form" @submit.prevent="applyBackground">
              <label class="background-url-field">
                <ImageIcon :size="16" aria-hidden="true" />
                <input
                  v-model="backgroundInput"
                  type="text"
                  inputmode="url"
                  autocomplete="off"
                  spellcheck="false"
                  maxlength="2048"
                  placeholder="https://example.com/background.jpg"
                  aria-label="背景图片 URL"
                  :disabled="backgroundBusy"
                />
              </label>
              <button type="submit" class="btn btn-primary btn-sm" :disabled="backgroundBusy">应用</button>
              <button
                v-if="theme.backgroundUrl"
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="backgroundBusy"
                @click="clearBackground"
              >
                <Trash2 :size="14" />
                清除
              </button>
            </form>
            <p v-if="backgroundError" class="form-error" role="alert">{{ backgroundError }}</p>
            <div v-if="theme.backgroundUrl" class="background-preview">
              <div class="background-preview-image" :style="backgroundPreviewStyle" aria-hidden="true"></div>
              <div class="background-preview-copy">
                <span>当前背景</span>
                <code>{{ theme.backgroundUrl }}</code>
              </div>
            </div>
          </section>

          <section v-if="brandingEditable" class="theme-section">
            <div class="theme-section-head">
              <h3>站点标识</h3>
            </div>
            <form class="branding-form" @submit.prevent="applyBranding">
              <label class="branding-field">
                <Type :size="16" aria-hidden="true" />
                <input
                  v-model="panelTitleInput"
                  type="text"
                  autocomplete="off"
                  spellcheck="false"
                  maxlength="80"
                  placeholder="面板名称"
                  aria-label="面板名称"
                  :disabled="brandingBusy"
                />
              </label>
              <label class="branding-field">
                <ImageIcon :size="16" aria-hidden="true" />
                <input
                  v-model="logoInput"
                  type="text"
                  inputmode="url"
                  autocomplete="off"
                  spellcheck="false"
                  maxlength="2048"
                  placeholder="https://example.com/logo.png"
                  aria-label="Logo 图片 URL"
                  :disabled="brandingBusy"
                />
              </label>
              <button type="submit" class="btn btn-primary btn-sm" :disabled="brandingBusy">应用</button>
            </form>
            <p v-if="brandingError" class="form-error" role="alert">{{ brandingError }}</p>
            <p class="branding-hint">站点名称和 Logo 全站共享，登录页也会同步显示；留空会用默认值。</p>
          </section>

        </div>

        <footer class="modal-footer">
          <button type="button" class="btn btn-secondary" @click="handleResetTheme">
            <RotateCcw :size="15" />
            恢复默认
          </button>
          <button type="button" class="btn btn-primary" @click="close">完成</button>
        </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  Check,
  Image as ImageIcon,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Trash2,
  Type,
  X,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import { markBackgroundSynced } from '../backgroundSync';
import { normalizeLogoUrlInput, useBranding } from '../branding';
import { persistFloatingWindows } from '../floatingPreferences';
import { backgroundRequestUrl, normalizeBackgroundUrl, useTheme } from '../theme';

const props = withDefaults(
  defineProps<{
    backgroundEditable?: boolean;
    brandingEditable?: boolean;
  }>(),
  { backgroundEditable: true, brandingEditable: true },
);
const { theme, presets, setMode, setPreset, setCustomAccent, setBackground, setGlass, resetTheme } =
  useTheme();
const { branding, setBranding } = useBranding();
const open = ref(false);
const dialog = ref<HTMLElement | null>(null);
const backgroundInput = ref('');
const backgroundError = ref('');
const backgroundBusy = ref(false);
const panelTitleInput = ref('');
const logoInput = ref('');
const brandingError = ref('');
const brandingBusy = ref(false);

function togglePersistFloatingWindows(): void {
  persistFloatingWindows.value = !persistFloatingWindows.value;
}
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
const backgroundPreviewStyle = computed(() =>
  theme.backgroundUrl
    ? { backgroundImage: `url(${JSON.stringify(backgroundRequestUrl(theme.backgroundUrl))})` }
    : {},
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

function settingsErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return error instanceof Error ? error.message : fallback;
}

async function saveBackground(value: string): Promise<void> {
  if (backgroundBusy.value || !props.backgroundEditable) {
    return;
  }
  const normalized = normalizeBackgroundUrl(value);
  if (normalized === null) {
    backgroundError.value = '请输入有效的 http:// 或 https:// 图片地址（不超过 2048 个字符）';
    return;
  }
  backgroundBusy.value = true;
  backgroundError.value = '';
  try {
    const response = await api.setBackgroundUrl(normalized);
    setBackground(response.backgroundUrl);
    backgroundInput.value = theme.backgroundUrl;
    markBackgroundSynced();
  } catch (caught) {
    backgroundError.value = settingsErrorMessage(caught, '保存背景设置失败');
  } finally {
    backgroundBusy.value = false;
  }
}

function applyBackground(): void {
  void saveBackground(backgroundInput.value);
}

function clearBackground(): void {
  void saveBackground('');
}

async function applyBranding(): Promise<void> {
  if (brandingBusy.value || !props.brandingEditable) {
    return;
  }
  const panelTitle = panelTitleInput.value.trim();
  if (panelTitle.length > 80) {
    brandingError.value = '面板名称不能超过 80 个字符';
    return;
  }
  const logoUrl = normalizeLogoUrlInput(logoInput.value);
  if (logoUrl === null) {
    brandingError.value = '请输入有效的 http://、https:// 或 / 开头的图片地址（不超过 2048 个字符）';
    return;
  }
  brandingBusy.value = true;
  brandingError.value = '';
  try {
    const response = await api.setBranding(panelTitle, logoUrl);
    setBranding(response);
    panelTitleInput.value = response.panelTitle;
    logoInput.value = response.logoUrl;
  } catch (caught) {
    brandingError.value = settingsErrorMessage(caught, '保存站点标识失败');
  } finally {
    brandingBusy.value = false;
  }
}

function handleResetTheme(): void {
  resetTheme();
  backgroundError.value = '';
  backgroundInput.value = theme.backgroundUrl;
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
      backgroundInput.value = theme.backgroundUrl;
      backgroundError.value = '';
      panelTitleInput.value = branding.panelTitle;
      logoInput.value = branding.logoUrl;
      brandingError.value = '';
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
