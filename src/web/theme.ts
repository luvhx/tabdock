import { nextTick, reactive } from 'vue';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DEFAULT_ACCENT_2,
  deriveCompanionAccent,
  migrateLegacyAccentPair,
  normalizeHexColor,
  resolveThemeColors,
  type AccentPreset,
  type EffectiveTheme,
} from './theme-colors';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface ThemePreferences {
  mode: ThemeMode;
  accent: string;
  accent2: string;
  backgroundUrl: string;
  glass: boolean;
}

export const THEME_STORAGE_KEY = 'tabquay.theme.v1';
const APPLIED_THEME_CACHE_KEY = 'tabquay.theme.applied.v1';
const LEGACY_THEME_STORAGE_KEY = 'tabdock.theme.v1';
const LEGACY_APPLIED_THEME_CACHE_KEY = 'tabdock.theme.applied.v1';

const mediaQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
const reducedMotionQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

const state = reactive<ThemePreferences>({
  mode: 'auto',
  accent: DEFAULT_ACCENT,
  accent2: DEFAULT_ACCENT_2,
  backgroundUrl: '',
  glass: true,
});

let initialized = false;
let systemPrefersDark = mediaQuery?.matches ?? true;
let backgroundCacheToken = Date.now();

function loadPreferences(): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    let raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    let fromLegacy = false;
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
      fromLegacy = Boolean(raw);
    }
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    state.mode = parsed.mode === 'light' || parsed.mode === 'dark' ? parsed.mode : 'auto';
    const storedAccent = normalizeHexColor(parsed.accent) ?? DEFAULT_ACCENT;
    const storedAccent2 = normalizeHexColor(parsed.accent2) ?? deriveCompanionAccent(storedAccent);
    const migrated = migrateLegacyAccentPair(storedAccent, storedAccent2);
    state.accent = migrated?.accent ?? storedAccent;
    state.accent2 = migrated?.accent2 ?? storedAccent2;
    state.backgroundUrl =
      normalizeBackgroundUrl(typeof parsed.backgroundUrl === 'string' ? parsed.backgroundUrl : '') ??
      '';
    state.glass = typeof parsed.glass === 'boolean' ? parsed.glass : true;
    if (migrated || fromLegacy) {
      persist();
    }
    if (fromLegacy) {
      window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    }
  } catch {
    // Ignore unavailable or malformed local preferences.
  }
}

function persist(): void {
  try {
    window.localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({
        mode: state.mode,
        accent: state.accent,
        accent2: state.accent2,
        backgroundUrl: state.backgroundUrl,
        glass: state.glass,
      }),
    );
  } catch {
    // Private browsing or quota errors should not break the UI.
  }
}

function effectiveTheme(): EffectiveTheme {
  if (state.mode === 'light' || state.mode === 'dark') {
    return state.mode;
  }
  return systemPrefersDark ? 'dark' : 'light';
}

function applyTheme(): void {
  if (typeof document === 'undefined') {
    return;
  }

  const theme = effectiveTheme();
  const colors = resolveThemeColors(state.accent, state.accent2, theme);
  const root = document.documentElement;
  const vars = {
    '--accent': colors.accent,
    '--accent-2': colors.accent2,
    '--accent-2-text': colors.accent2Text,
    '--accent-rgb': colors.accentRgb,
    '--accent-2-rgb': colors.accent2Rgb,
    '--accent-ink': colors.accentInk,
    '--custom-bg-image': backgroundImageCss(state.backgroundUrl),
  };

  root.dataset.theme = theme;
  root.dataset.glass = state.glass ? 'true' : 'false';
  root.style.colorScheme = theme;
  if (state.backgroundUrl) {
    root.dataset.customBackground = 'true';
  } else {
    delete root.dataset.customBackground;
  }
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'light' ? '#f3f6fb' : '#070b14');
  }

  try {
      window.localStorage.setItem(
        APPLIED_THEME_CACHE_KEY,
      JSON.stringify({
        theme,
        vars,
        customBackground: Boolean(state.backgroundUrl),
        glass: state.glass,
        }),
      );
      window.localStorage.removeItem(LEGACY_APPLIED_THEME_CACHE_KEY);
  } catch {
    // The cache is only an anti-flash optimization.
  }
}

function handleMediaChange(event: MediaQueryListEvent): void {
  systemPrefersDark = event.matches;
  if (state.mode === 'auto') {
    applyWithMotion(applyTheme);
  }
}

function handleStorage(event: StorageEvent): void {
  if (event.key !== THEME_STORAGE_KEY) {
    return;
  }
  loadPreferences();
  applyWithMotion(applyTheme);
}

function applyWithMotion(update: () => void): void {
  if (
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function' ||
    reducedMotionQuery?.matches
  ) {
    update();
    return;
  }

  document.startViewTransition(async () => {
    update();
    await nextTick();
  });
}

export function initTheme(): void {
  if (initialized) {
    return;
  }
  initialized = true;

  loadPreferences();
  if (mediaQuery) {
    mediaQuery.addEventListener('change', handleMediaChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
  applyTheme();
}

export function setThemeMode(mode: ThemeMode): void {
  applyWithMotion(() => {
    state.mode = mode;
    persist();
    applyTheme();
  });
}

export function applyAccentPreset(preset: AccentPreset): void {
  applyWithMotion(() => {
    state.accent = preset.accent;
    state.accent2 = preset.accent2;
    persist();
    applyTheme();
  });
}

export function setCustomAccent(value: string): void {
  const accent = normalizeHexColor(value);
  if (!accent) {
    return;
  }
  state.accent = accent;
  state.accent2 = deriveCompanionAccent(accent);
  persist();
  applyTheme();
}

export function resetTheme(): void {
  applyWithMotion(() => {
    state.mode = 'auto';
    state.accent = DEFAULT_ACCENT;
    state.accent2 = DEFAULT_ACCENT_2;
    state.glass = true;
    persist();
    applyTheme();
  });
}

export function normalizeBackgroundUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.length > 2048) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}

export function setGlassEnabled(enabled: boolean): void {
  applyWithMotion(() => {
    state.glass = enabled;
    persist();
    applyTheme();
  });
}

export function backgroundImageCss(url: string): string {
  return url
    ? `url(${JSON.stringify(backgroundRequestUrl(url))}) center / cover no-repeat`
    : 'none';
}

export function backgroundRequestUrl(url: string): string {
  if (!url) {
    return '';
  }
  try {
    const parsed = new URL(url);
    if (
      /(?:^|[?&])(?:sig|signature|token|expires|policy|key-pair-id|x-amz-[^=]+)=/i.test(
        parsed.search,
      )
    ) {
      return url;
    }
    parsed.searchParams.set('_tabquay_bg', String(backgroundCacheToken));
    return parsed.href;
  } catch {
    return url;
  }
}

export function setCustomBackground(value: string): string | null {
  const url = normalizeBackgroundUrl(value);
  if (url === null) {
    return '请输入有效的 http:// 或 https:// 图片地址（不超过 2048 个字符）';
  }
  state.backgroundUrl = url;
  backgroundCacheToken = Date.now();
  persist();
  applyTheme();
  return null;
}

export function useTheme() {
  return {
    theme: state,
    presets: ACCENT_PRESETS,
    setMode: setThemeMode,
    setPreset: applyAccentPreset,
    setCustomAccent,
    setBackground: setCustomBackground,
    setGlass: setGlassEnabled,
    resetTheme,
  };
}
