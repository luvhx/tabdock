export type EffectiveTheme = 'light' | 'dark';

export interface AccentPreset {
  id: string;
  name: string;
  accent: string;
  accent2: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'cyan', name: '青蓝', accent: '#22d3ee', accent2: '#818cf8' },
  { id: 'emerald', name: '翡翠', accent: '#34d399', accent2: '#22d3ee' },
  { id: 'violet', name: '紫罗兰', accent: '#a78bfa', accent2: '#f472b6' },
  { id: 'amber', name: '琥珀', accent: '#fbbf24', accent2: '#fb7185' },
  { id: 'rose', name: '玫瑰', accent: '#fb7185', accent2: '#a78bfa' },
  { id: 'blue', name: '海蓝', accent: '#60a5fa', accent2: '#818cf8' },
  { id: 'sakura', name: '樱花', accent: '#f9a8d4', accent2: '#f472b6' },
];

export const DEFAULT_ACCENT = ACCENT_PRESETS[0]?.accent ?? '#22d3ee';
export const DEFAULT_ACCENT_2 = ACCENT_PRESETS[0]?.accent2 ?? '#818cf8';

const LEGACY_ACCENT_PRESETS: AccentPreset[] = [
  { id: 'cyan', name: '青蓝', accent: '#6bb9bd', accent2: '#8da5ce' },
  { id: 'emerald', name: '翡翠', accent: '#6dbaa1', accent2: '#80b8c6' },
  { id: 'violet', name: '紫罗兰', accent: '#9b83c3', accent2: '#c695c2' },
  { id: 'amber', name: '琥珀', accent: '#ca9e72', accent2: '#d29089' },
  { id: 'rose', name: '玫瑰', accent: '#c98798', accent2: '#ab90cb' },
  { id: 'blue', name: '海蓝', accent: '#759bc7', accent2: '#95a1d0' },
];

export interface AccentPair {
  accent: string;
  accent2: string;
}

export function migrateLegacyAccentPair(
  accentValue: string,
  accent2Value: string,
): AccentPair | null {
  const accent = normalizeHexColor(accentValue);
  const accent2 = normalizeHexColor(accent2Value);
  if (!accent || !accent2) {
    return null;
  }

  const legacy = LEGACY_ACCENT_PRESETS.find(
    (preset) => preset.accent === accent && preset.accent2 === accent2,
  );
  if (!legacy) {
    return null;
  }

  const next = ACCENT_PRESETS.find((preset) => preset.id === legacy.id);
  return next ? { accent: next.accent, accent2: next.accent2 } : null;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

export interface ResolvedThemeColors {
  accent: string;
  accent2: string;
  accent2Text: string;
  accentRgb: string;
  accent2Rgb: string;
  accentInk: string;
}

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  let hex = value.trim().toLowerCase();
  if (!hex.startsWith('#')) {
    hex = `#${hex}`;
  }
  if (/^#[0-9a-f]{3}$/.test(hex)) {
    hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return { h: 0, s: 0, l: lightness };
  }

  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue: number;

  if (max === red) {
    hue = (green - blue) / delta + (green < blue ? 6 : 0);
  } else if (max === green) {
    hue = (blue - red) / delta + 2;
  } else {
    hue = (red - green) / delta + 4;
  }

  return { h: hue * 60, s: saturation, l: lightness };
}

function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const saturation = Math.max(0, Math.min(1, s));
  const lightness = Math.max(0, Math.min(1, l));
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = hue / 60;
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
  const match = lightness - chroma / 2;

  let red = 0;
  let green = 0;
  let blue = 0;

  if (segment < 1) {
    red = chroma;
    green = secondary;
  } else if (segment < 2) {
    red = secondary;
    green = chroma;
  } else if (segment < 3) {
    green = chroma;
    blue = secondary;
  } else if (segment < 4) {
    green = secondary;
    blue = chroma;
  } else if (segment < 5) {
    red = secondary;
    blue = chroma;
  } else {
    red = chroma;
    blue = secondary;
  }

  return {
    r: Math.round((red + match) * 255),
    g: Math.round((green + match) * 255),
    b: Math.round((blue + match) * 255),
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b]
    .map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0'))
    .join('')}`;
}

function toRgbString({ r, g, b }: Rgb): string {
  return `${r}, ${g}, ${b}`;
}

function linearChannel(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

function contrastRatio(left: number, right: number): number {
  const light = Math.max(left, right);
  const dark = Math.min(left, right);
  return (light + 0.05) / (dark + 0.05);
}

function accentForTheme(hex: string, theme: EffectiveTheme): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  if (theme === 'light') {
    hsl.l = Math.min(hsl.l, 0.44);
  } else {
    hsl.l = Math.max(hsl.l, 0.52);
  }
  return rgbToHex(hslToRgb(hsl));
}

function accent2ForTheme(hex: string, theme: EffectiveTheme): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  if (theme === 'dark') {
    hsl.l = Math.max(hsl.l, 0.52);
  }
  return rgbToHex(hslToRgb(hsl));
}

export function deriveCompanionAccent(accent: string): string {
  const safeAccent = normalizeHexColor(accent) ?? DEFAULT_ACCENT;
  const hsl = rgbToHsl(hexToRgb(safeAccent));
  hsl.h = (hsl.h + 38) % 360;
  return rgbToHex(hslToRgb(hsl));
}

export function resolveThemeColors(
  accentValue: string,
  accent2Value: string,
  theme: EffectiveTheme,
): ResolvedThemeColors {
  const baseAccent = normalizeHexColor(accentValue) ?? DEFAULT_ACCENT;
  const baseAccent2 = normalizeHexColor(accent2Value) ?? deriveCompanionAccent(baseAccent);
  const accent = accentForTheme(baseAccent, theme);
  const accent2 = accent2ForTheme(baseAccent2, theme);
  const accent2Text = accentForTheme(baseAccent2, theme);
  const accentRgb = hexToRgb(accent);
  const accent2Rgb = hexToRgb(accent2);
  const accentLuminance = relativeLuminance(accentRgb);
  const darkInkLuminance = relativeLuminance({ r: 4, g: 17, b: 31 });
  const accentInk =
    contrastRatio(accentLuminance, 1) >= contrastRatio(accentLuminance, darkInkLuminance)
      ? '#ffffff'
      : '#04111f';

  return {
    accent,
    accent2,
    accent2Text,
    accentRgb: toRgbString(accentRgb),
    accent2Rgb: toRgbString(accent2Rgb),
    accentInk,
  };
}
