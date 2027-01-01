import { describe, expect, it } from 'vitest';
import {
  isSupportedIconLibrary,
  isValidDashboardIcon,
  isValidIconifyIcon,
  searchDashboardCatalog,
} from '../src/server/icons.js';
import { proxiedIconUrl } from '../src/web/utils.js';

const dashboardEntries = [
  {
    slug: 'plex',
    format: 'svg' as const,
    searchSlug: 'plex',
    searchAliases: ['plexmediaserver'],
    searchCategories: ['media'],
  },
  {
    slug: 'plex-meta-manager',
    format: 'png' as const,
    searchSlug: 'plexmetamanager',
    searchAliases: [],
    searchCategories: ['media'],
  },
  {
    slug: 'adguard-home',
    format: 'svg' as const,
    searchSlug: 'adguardhome',
    searchAliases: ['adguard'],
    searchCategories: ['network'],
  },
];

describe('Dashboard Icons search', () => {
  it('matches by slug, alias and category and preserves result URLs', () => {
    const plex = searchDashboardCatalog('plex', dashboardEntries, 20);
    expect(plex.icons.map((icon) => icon.name)).toEqual(['plex', 'plex-meta-manager']);
    expect(plex.icons[0]).toMatchObject({
      id: 'dashboard-icons:plex',
      url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/plex.svg',
      previewUrl: '/api/public/icons/dashboard/svg/plex.svg',
      collection: 'Dashboard Icons',
      source: 'dashboard-icons',
    });
    expect(plex.icons[1]).toMatchObject({
      url: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/plex-meta-manager.png',
      previewUrl: '/api/public/icons/dashboard/png/plex-meta-manager.png',
    });
    expect(searchDashboardCatalog('plexmediaserver', dashboardEntries, 20).icons[0]?.name).toBe('plex');
    expect(searchDashboardCatalog('network', dashboardEntries, 20).icons[0]?.name).toBe('adguard-home');
    expect(searchDashboardCatalog('adguard-home', dashboardEntries, 20).total).toBe(1);
  });

  it('respects the result limit and returns no results for an empty query', () => {
    expect(searchDashboardCatalog('plex', dashboardEntries, 1).icons).toHaveLength(1);
    expect(searchDashboardCatalog('   ', dashboardEntries, 20)).toEqual({ icons: [], total: 0 });
  });
});

describe('icon source validation', () => {
  it('recognizes supported libraries and rejects unknown ones', () => {
    expect(isSupportedIconLibrary('all')).toBe(true);
    expect(isSupportedIconLibrary('dashboard-icons')).toBe(true);
    expect(isSupportedIconLibrary('simple-icons')).toBe(true);
    expect(isSupportedIconLibrary('unknown')).toBe(false);
  });

  it('validates proxy-safe icon names and formats', () => {
    expect(isValidIconifyIcon('simple-icons', 'github')).toBe(true);
    expect(isValidIconifyIcon('../evil', 'github')).toBe(false);
    expect(isValidDashboardIcon('svg', 'adguard-home')).toBe(true);
    expect(isValidDashboardIcon('png', '3xui')).toBe(true);
    expect(isValidDashboardIcon('gif', 'plex')).toBe(false);
    expect(isValidDashboardIcon('svg', '../plex')).toBe(false);
  });
});

describe('proxied icon display URLs', () => {
  it('routes Iconify and Dashboard Icons through the local proxy', () => {
    expect(proxiedIconUrl('https://api.iconify.design/simple-icons/github.svg')).toBe(
      '/api/public/icons/iconify/simple-icons/github.svg',
    );
    expect(
      proxiedIconUrl('https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/plex.svg'),
    ).toBe('/api/public/icons/dashboard/svg/plex.svg');
    expect(
      proxiedIconUrl('https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/3xui.png?x=1'),
    ).toBe('/api/public/icons/dashboard/png/3xui.png');
  });

  it('leaves custom icon URLs untouched', () => {
    expect(proxiedIconUrl('https://example.com/custom.png')).toBe('https://example.com/custom.png');
  });
});
