export type IconSource = 'iconify' | 'dashboard-icons' | 'local';

export interface IconSearchItem {
  id: string;
  name: string;
  url: string;
  previewUrl: string;
  collection: string;
  source: IconSource;
}

export interface IconSearchResponse {
  icons: IconSearchItem[];
  total: number;
}

interface IconifySearchPayload {
  icons?: unknown;
  total?: unknown;
  collections?: Record<string, { name?: string }>;
}

interface DashboardCatalog {
  version?: unknown;
  aliases?: unknown;
  categories?: unknown;
  rows?: unknown;
}

interface DashboardCatalogMeta {
  aliases: unknown;
  categories: unknown;
  rows: unknown;
}

interface DashboardIconEntry {
  slug: string;
  format: 'svg' | 'png' | 'webp';
  searchSlug: string;
  searchAliases: string[];
  searchCategories: string[];
}

const ICONIFY_API = 'https://api.iconify.design';
const ICONIFY_PREFIXES = [
  'logos',
  'simple-icons',
  'skill-icons',
  'devicon',
  'lucide',
  'tabler',
  'ph',
  'ri',
  'mdi',
  'material-symbols',
  'fa6-brands',
  'fa6-solid',
] as const;
const DASHBOARD_CATALOG_URL = 'https://dashboardicons.com/api/icons/search/compact-v1';
const DASHBOARD_CDN_BASE = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons';
const DASHBOARD_CATALOG_TTL_MS = 30 * 60 * 1000;
const ICON_FETCH_TIMEOUT_MS = 15_000;
const MAX_ICON_CACHE_ENTRIES = 600;
const MAX_ICON_BYTES = 5 * 1024 * 1024;

type CachedIcon = { body: Buffer; contentType: string };

let dashboardCatalogCache: DashboardIconEntry[] | null = null;
let dashboardCatalogExpiresAt = 0;
let dashboardCatalogPromise: Promise<DashboardIconEntry[]> | null = null;
const iconCache = new Map<string, CachedIcon>();

export function normalizeSearchTerm(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}\p{N}]+/gu, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

async function fetchWithTimeout(
  url: string,
  init: Parameters<typeof fetch>[1] = {},
  timeoutMs = ICON_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function buildIconifyUrl(prefix: string, name: string): string {
  return `${ICONIFY_API}/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
}

function buildIconifyPreviewUrl(prefix: string, name: string): string {
  return `/api/public/icons/iconify/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
}

function buildDashboardUrl(format: string, slug: string): string {
  return `${DASHBOARD_CDN_BASE}/${format}/${encodeURIComponent(slug)}.${format}`;
}

function buildDashboardPreviewUrl(format: string, slug: string): string {
  return `/api/public/icons/dashboard/${format}/${encodeURIComponent(slug)}.${format}`;
}

function parseIconifyResults(payload: IconifySearchPayload): IconSearchResponse {
  const collectionNames = isRecord(payload.collections) ? payload.collections : {};
  const rawIcons = Array.isArray(payload.icons) ? payload.icons : [];
  const icons: IconSearchItem[] = rawIcons
    .filter((id): id is string => typeof id === 'string')
    .map((id) => {
      const separator = id.indexOf(':');
      const prefix = separator >= 0 ? id.slice(0, separator) : '';
      const name = separator >= 0 ? id.slice(separator + 1) : id;
      const collection = isRecord(collectionNames[prefix])
        ? String((collectionNames[prefix] as { name?: unknown }).name ?? prefix)
        : prefix;
      return {
        id,
        name,
        url: buildIconifyUrl(prefix, name),
        previewUrl: buildIconifyPreviewUrl(prefix, name),
        collection,
        source: 'iconify' as const,
      };
    })
    .filter((item) => item.name !== '');
  return {
    icons,
    total: typeof payload.total === 'number' ? payload.total : icons.length,
  };
}

async function searchIconify(
  query: string,
  prefixes: readonly string[],
  limit: number,
): Promise<IconSearchResponse> {
  const params = new URLSearchParams({
    query,
    limit: String(limit),
    prefixes: prefixes.join(','),
  });
  const response = await fetchWithTimeout(`${ICONIFY_API}/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Iconify 搜索失败（HTTP ${response.status}）`);
  }
  const payload = (await response.json()) as IconifySearchPayload;
  return parseIconifyResults(payload);
}

function dashboardRowsToEntries(meta: DashboardCatalogMeta): DashboardIconEntry[] {
  const aliases = Array.isArray(meta.aliases) ? meta.aliases : [];
  const categories = Array.isArray(meta.categories) ? meta.categories : [];
  const rows = Array.isArray(meta.rows) ? meta.rows : [];
  const entries: DashboardIconEntry[] = [];
  for (const rawRow of rows) {
    if (!Array.isArray(rawRow) || rawRow[0] !== 0) {
      continue;
    }
    const slug = rawRow[1];
    const format = rawRow[3];
    if (
      typeof slug !== 'string' ||
      !/^[a-z0-9][a-z0-9-]*$/.test(slug) ||
      (format !== 'svg' && format !== 'png' && format !== 'webp')
    ) {
      continue;
    }
    const aliasValues = Array.isArray(aliases[rawRow[4]]) && isStringArray(aliases[rawRow[4]])
      ? (aliases[rawRow[4]] as string[])
      : [];
    const categoryValues =
      Array.isArray(categories[rawRow[5]]) && isStringArray(categories[rawRow[5]])
        ? (categories[rawRow[5]] as string[])
        : [];
    entries.push({
      slug,
      format,
      searchSlug: normalizeSearchTerm(slug),
      searchAliases: aliasValues.map(normalizeSearchTerm).filter(Boolean),
      searchCategories: categoryValues.map(normalizeSearchTerm).filter(Boolean),
    });
  }
  return entries;
}

async function loadDashboardCatalog(): Promise<DashboardIconEntry[]> {
  if (dashboardCatalogCache && Date.now() < dashboardCatalogExpiresAt) {
    return dashboardCatalogCache;
  }
  if (dashboardCatalogPromise) {
    return dashboardCatalogPromise;
  }
  dashboardCatalogPromise = (async () => {
    const response = await fetchWithTimeout(DASHBOARD_CATALOG_URL, {
      headers: { Accept: 'application/json' },
    }, 20_000);
    if (!response.ok) {
      throw new Error(`Dashboard Icons 目录读取失败（HTTP ${response.status}）`);
    }
    const payload = (await response.json()) as DashboardCatalog;
    if (payload.version !== 1 || !isRecord(payload)) {
      throw new Error('Dashboard Icons 目录格式不支持');
    }
    const entries = dashboardRowsToEntries({
      aliases: payload.aliases,
      categories: payload.categories,
      rows: payload.rows,
    });
    dashboardCatalogCache = entries;
    dashboardCatalogExpiresAt = Date.now() + DASHBOARD_CATALOG_TTL_MS;
    return entries;
  })();
  try {
    return await dashboardCatalogPromise;
  } catch (error) {
    if (dashboardCatalogCache) {
      return dashboardCatalogCache;
    }
    throw error;
  } finally {
    dashboardCatalogPromise = null;
  }
}

export function searchDashboardCatalog(
  query: string,
  entries: DashboardIconEntry[],
  limit: number,
): IconSearchResponse {
  const normalized = normalizeSearchTerm(query);
  if (!normalized) {
    return { icons: [], total: 0 };
  }
  const matches: Array<{ score: number; entry: DashboardIconEntry }> = [];
  for (const entry of entries) {
    let score: number | null = null;
    if (entry.searchSlug === normalized) {
      score = 0;
    } else if (entry.searchSlug.startsWith(normalized)) {
      score = 1;
    } else if (entry.searchAliases.includes(normalized)) {
      score = 2;
    } else if (entry.searchAliases.some((alias) => alias.startsWith(normalized))) {
      score = 3;
    } else if (entry.searchSlug.includes(normalized)) {
      score = 4;
    } else if (entry.searchAliases.some((alias) => alias.includes(normalized))) {
      score = 5;
    } else if (entry.searchCategories.some((category) => category.includes(normalized))) {
      score = 6;
    }
    if (score !== null) {
      matches.push({ score, entry });
    }
  }
  matches.sort((left, right) => {
    if (left.score !== right.score) {
      return left.score - right.score;
    }
    if (left.entry.slug.length !== right.entry.slug.length) {
      return left.entry.slug.length - right.entry.slug.length;
    }
    return left.entry.slug.localeCompare(right.entry.slug);
  });
  const icons = matches.slice(0, limit).map(({ entry }) => ({
    id: `dashboard-icons:${entry.slug}`,
    name: entry.slug,
    url: buildDashboardUrl(entry.format, entry.slug),
    previewUrl: buildDashboardPreviewUrl(entry.format, entry.slug),
    collection: 'Dashboard Icons',
    source: 'dashboard-icons' as const,
  }));
  return { icons, total: matches.length };
}

async function searchDashboard(query: string, limit: number): Promise<IconSearchResponse> {
  const entries = await loadDashboardCatalog();
  return searchDashboardCatalog(query, entries, limit);
}

export function isSupportedIconLibrary(library: string): boolean {
  return library === 'all' || library === 'dashboard-icons' || (ICONIFY_PREFIXES as readonly string[]).includes(library);
}

export async function searchIcons(
  query: string,
  library: string,
  limit = 72,
): Promise<IconSearchResponse> {
  const trimmed = query.trim();
  const boundedLimit = Math.min(Math.max(limit, 1), 96);
  if (!trimmed) {
    return { icons: [], total: 0 };
  }
  if (!isSupportedIconLibrary(library)) {
    throw new Error('不支持的图标库');
  }
  if (library === 'dashboard-icons') {
    return searchDashboard(trimmed, boundedLimit);
  }
  if (library !== 'all') {
    return searchIconify(trimmed, [library], boundedLimit);
  }

  const [iconifyResult, dashboardResult] = await Promise.allSettled([
    searchIconify(trimmed, ICONIFY_PREFIXES, boundedLimit),
    searchDashboard(trimmed, boundedLimit),
  ]);
  if (iconifyResult.status === 'rejected' && dashboardResult.status === 'rejected') {
    throw new Error('无法获取在线图标，请检查服务器外网连接');
  }
  const iconifyIcons = iconifyResult.status === 'fulfilled' ? iconifyResult.value.icons : [];
  const dashboardIcons = dashboardResult.status === 'fulfilled' ? dashboardResult.value.icons : [];
  const merged: IconSearchItem[] = [];
  for (let index = 0; index < Math.max(iconifyIcons.length, dashboardIcons.length); index += 1) {
    if (iconifyIcons[index]) {
      merged.push(iconifyIcons[index]!);
    }
    if (dashboardIcons[index]) {
      merged.push(dashboardIcons[index]!);
    }
    if (merged.length >= boundedLimit) {
      break;
    }
  }
  const iconifyTotal = iconifyResult.status === 'fulfilled' ? iconifyResult.value.total : 0;
  const dashboardTotal = dashboardResult.status === 'fulfilled' ? dashboardResult.value.total : 0;
  return { icons: merged.slice(0, boundedLimit), total: iconifyTotal + dashboardTotal };
}

async function fetchIcon(url: string, contentType: string): Promise<CachedIcon> {
  const response = await fetchWithTimeout(url);
  if (!response.ok) {
    throw new Error(`图标下载失败（HTTP ${response.status}）`);
  }
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > MAX_ICON_BYTES) {
    throw new Error('图标文件过大');
  }
  return { body, contentType };
}

async function getCachedIcon(key: string, url: string, contentType: string): Promise<CachedIcon> {
  const cached = iconCache.get(key);
  if (cached) {
    return cached;
  }
  const icon = await fetchIcon(url, contentType);
  if (iconCache.size >= MAX_ICON_CACHE_ENTRIES) {
    const oldestKey = iconCache.keys().next().value;
    if (oldestKey) {
      iconCache.delete(oldestKey);
    }
  }
  iconCache.set(key, icon);
  return icon;
}

export function isValidIconifyIcon(prefix: string, name: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/.test(prefix) && /^[a-z0-9][a-z0-9-]*$/.test(name);
}

export function isValidDashboardIcon(format: string, slug: string): boolean {
  return (
    (format === 'svg' || format === 'png' || format === 'webp') &&
    /^[a-z0-9][a-z0-9-]*$/.test(slug)
  );
}

export async function getIconifyIcon(prefix: string, name: string): Promise<CachedIcon> {
  if (!isValidIconifyIcon(prefix, name)) {
    throw new Error('无效的图标名称');
  }
  return getCachedIcon(`iconify:${prefix}/${name}`, buildIconifyUrl(prefix, name), 'image/svg+xml');
}

export async function getDashboardIcon(format: string, slug: string): Promise<CachedIcon> {
  if (!isValidDashboardIcon(format, slug)) {
    throw new Error('无效的图标名称');
  }
  const contentType = format === 'svg' ? 'image/svg+xml' : `image/${format}`;
  return getCachedIcon(
    `dashboard:${format}/${slug}`,
    buildDashboardUrl(format, slug),
    contentType,
  );
}
