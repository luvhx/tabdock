import { describe, expect, it } from 'vitest';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DEFAULT_ACCENT_2,
  deriveCompanionAccent,
  migrateLegacyAccentPair,
  normalizeHexColor,
  resolveThemeColors,
} from '../src/web/theme-colors.js';

describe('theme color utilities', () => {
  it('keeps the default accent pair in the dark theme', () => {
    const colors = resolveThemeColors(DEFAULT_ACCENT, DEFAULT_ACCENT_2, 'dark');
    expect(colors.accent).toBe('#22d3ee');
    expect(colors.accent2).toBe('#818cf8');
    expect(colors.accentRgb).toBe('34, 211, 238');
    expect(colors.accentInk).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keeps the light-theme gradient pair bright but darkens accent text', () => {
    const colors = resolveThemeColors(DEFAULT_ACCENT, DEFAULT_ACCENT_2, 'light');
    expect(colors.accent).not.toBe(DEFAULT_ACCENT);
    expect(colors.accent2).toBe(DEFAULT_ACCENT_2);
    expect(colors.accent2Text).not.toBe(colors.accent2);
    expect(colors.accentInk).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('normalizes short hex colors and rejects invalid values', () => {
    expect(normalizeHexColor('#abc')).toBe('#aabbcc');
    expect(normalizeHexColor('22d3ee')).toBe('#22d3ee');
    expect(normalizeHexColor('#12')).toBeNull();
    expect(normalizeHexColor(null)).toBeNull();
  });

  it('derives a valid companion accent color', () => {
    const companion = deriveCompanionAccent(DEFAULT_ACCENT);
    expect(companion).toMatch(/^#[0-9a-f]{6}$/);
    expect(companion).not.toBe(DEFAULT_ACCENT);
  });

  it('migrates the previous low-saturation presets back to the standard palette', () => {
    expect(migrateLegacyAccentPair('#6bb9bd', '#8da5ce')).toEqual({
      accent: DEFAULT_ACCENT,
      accent2: DEFAULT_ACCENT_2,
    });
    const violet = ACCENT_PRESETS.find((preset) => preset.id === 'violet');
    expect(migrateLegacyAccentPair('#9b83c3', '#c695c2')).toEqual({
      accent: violet?.accent,
      accent2: violet?.accent2,
    });
    expect(migrateLegacyAccentPair('#6bb9bd', '#123456')).toBeNull();
  });

  it('provides a valid color for every built-in preset in both themes', () => {
    for (const preset of ACCENT_PRESETS) {
      for (const theme of ['light', 'dark'] as const) {
        const colors = resolveThemeColors(preset.accent, preset.accent2, theme);
        expect(colors.accent).toMatch(/^#[0-9a-f]{6}$/);
        expect(colors.accent2).toMatch(/^#[0-9a-f]{6}$/);
        expect(colors.accent2Text).toMatch(/^#[0-9a-f]{6}$/);
        expect(['#ffffff', '#04111f']).toContain(colors.accentInk);
      }
    }
  });

  it('includes the sakura preset', () => {
    expect(ACCENT_PRESETS).toContainEqual({
      id: 'sakura',
      name: '樱花',
      accent: '#f9a8d4',
      accent2: '#f472b6',
    });
  });
});
