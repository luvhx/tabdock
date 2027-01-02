import { describe, expect, it } from 'vitest';
import {
  backgroundImageCss,
  backgroundRequestUrl,
  normalizeBackgroundUrl,
} from '../src/web/theme.js';

describe('custom background URL utilities', () => {
  it('accepts and trims http/https image URLs', () => {
    expect(normalizeBackgroundUrl('  https://example.com/bg.jpg  ')).toBe(
      'https://example.com/bg.jpg',
    );
    expect(normalizeBackgroundUrl('http://example.com/bg.jpg?size=large')).toBe(
      'http://example.com/bg.jpg?size=large',
    );
  });

  it('treats an empty value as clearing the background', () => {
    expect(normalizeBackgroundUrl('   ')).toBe('');
  });

  it('rejects relative, malformed and non-http URLs', () => {
    expect(normalizeBackgroundUrl('/background.jpg')).toBeNull();
    expect(normalizeBackgroundUrl('background.jpg')).toBeNull();
    expect(normalizeBackgroundUrl('ftp://example.com/bg.jpg')).toBeNull();
    expect(normalizeBackgroundUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeBackgroundUrl('not a url')).toBeNull();
  });

  it('rejects URLs longer than 2048 characters', () => {
    expect(normalizeBackgroundUrl(`https://example.com/${'a'.repeat(2048)}`)).toBeNull();
  });

  it('builds a cover/no-repeat image layer for CSS', () => {
    expect(backgroundImageCss('https://example.com/bg.jpg')).toMatch(
      /^url\("https:\/\/example\.com\/bg\.jpg\?_tabquay_bg=\d+"\) center \/ cover no-repeat$/,
    );
    expect(backgroundImageCss('')).toBe('none');
    expect(backgroundRequestUrl('https://example.com/bg.jpg?sig=abc')).toBe(
      'https://example.com/bg.jpg?sig=abc',
    );
  });
});
