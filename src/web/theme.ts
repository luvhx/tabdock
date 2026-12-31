import { reactive } from 'vue';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DEFAULT_ACCENT_2,
  deriveCompanionAccent,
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
}

export const THEME_STORAGE_KEY = 'tabdock.theme.v1';
const APPLIED_THEME_CACHE_KEY = 'tabdock.theme.applied.v1';

const mediaQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

const state = reactive<ThemePreferences>({
  mode: 'auto',
  accent: DEFAULT_ACCENT,
  accent2: DEFAULT_ACCENT_2,
});

let initialized = false;
let systemPrefersDark = mediaQuery?.matches ?? true;

function loadPreferences(): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    state.mode = parsed.mode === 'light' || parsed.mode === 'dark' ? parsed.mode : 'auto';
    state.accent = normalizeHexColor(parsed.accent) ?? DEFAULT_ACCENT;
    state.accent2 = normalizeHexColor(parsed.accent2) ?? deriveCompanionAccent(state.accent);
  } catch {
    // Ignore unavailable or malformed local preferences.
  }
}

function persist(): void {
  try {
    window.localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ mode: state.mode, accent: state.accent, accent2: state.accent2 }),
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
  };

  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'light' ? '#f3f6fb' : '#070b14');
  }

  try {
    window.localStorage.setItem(APPLIED_THEME_CACHE_KEY, JSON.stringify({ theme, vars }));
  } catch {
    // The cache is only an anti-flash optimization.
  }
}

function handleMediaChange(event: MediaQueryListEvent): void {
  systemPrefersDark = event.matches;
  if (state.mode === 'auto') {
    applyTheme();
  }
}

function handleStorage(event: StorageEvent): void {
  if (event.key !== THEME_STORAGE_KEY) {
    return;
  }
  loadPreferences();
  applyTheme();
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
  state.mode = mode;
  persist();
  applyTheme();
}

export function applyAccentPreset(preset: AccentPreset): void {
  state.accent = preset.accent;
  state.accent2 = preset.accent2;
  persist();
  applyTheme();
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
  state.mode = 'auto';
  state.accent = DEFAULT_ACCENT;
  state.accent2 = DEFAULT_ACCENT_2;
  persist();
  applyTheme();
}

export function useTheme() {
  return {
    theme: state,
    presets: ACCENT_PRESETS,
    setMode: setThemeMode,
    setPreset: applyAccentPreset,
    setCustomAccent,
    resetTheme,
  };
}
