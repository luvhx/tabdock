import type {
  AlertLogEntry,
  AuthResponse,
  AlertSettingsResponse,
  AuthSession,
  BackgroundSettingResponse,
  BootstrapResponse,
  BackupBundle,
  BackupRestoreMode,
  BrandingResponse,
  ContainerOptionsResponse,
  FrameCheckResponse,
  Group,
  OpenMode,
  IconSearchResponse,
  LineMode,
  LocalIconCandidatesResponse,
  LocalIconCleanupResponse,
  LocalIconResponse,
  StatusResponse,
  StatusHistoryResponse,
  Tag,
  TagHistoryResponse,
  TagInput,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let csrfToken = '';

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

export function getCsrfToken(): string {
  return csrfToken;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  rawBody?: BodyInit;
  contentType?: string;
  skipAuthRedirect?: boolean;
  withCsrf?: boolean;
  signal?: AbortSignal;
}

function redirectToLogin(): void {
  if (window.location.pathname === '/login') {
    return;
  }
  const redirect = `${window.location.pathname}${window.location.search}`;
  window.location.assign(`/login?redirect=${encodeURIComponent(redirect)}`);
}

async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (options.rawBody !== undefined) {
    body = options.rawBody;
    if (options.contentType) {
      headers['Content-Type'] = options.contentType;
    }
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (method !== 'GET' && options.withCsrf !== false && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (caught) {
    if (options.signal?.aborted) {
      throw caught;
    }
    throw new ApiError('无法连接服务器，请检查网络后重试', 0);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : `请求失败（HTTP ${response.status}）`;

    if (response.status === 401 && !options.skipAuthRedirect) {
      redirectToLogin();
    }
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export const api = {
  async login(username: string, password: string): Promise<AuthResponse> {
    const response = await apiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      skipAuthRedirect: true,
      withCsrf: false,
    });
    setCsrfToken(response.csrfToken);
    return response;
  },

  async logout(): Promise<void> {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setCsrfToken('');
  },

  async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthResponse> {
    const response = await apiFetch<AuthResponse>('/api/auth/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    setCsrfToken(response.csrfToken);
    return response;
  },

  async logoutAll(): Promise<void> {
    await apiFetch<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' });
    setCsrfToken('');
  },

  async getSessions(): Promise<{ sessions: AuthSession[] }> {
    return apiFetch<{ sessions: AuthSession[] }>('/api/auth/sessions');
  },

  async revokeSession(id: string): Promise<void> {
    await apiFetch<{ ok: boolean }>(`/api/auth/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getBootstrap(): Promise<BootstrapResponse> {
    const response = await apiFetch<BootstrapResponse>('/api/bootstrap');
    setCsrfToken(response.csrfToken);
    return response;
  },

  async getStatus(): Promise<StatusResponse> {
    return apiFetch<StatusResponse>('/api/status');
  },

  async getStatusHistory(): Promise<StatusHistoryResponse> {
    return apiFetch<StatusHistoryResponse>('/api/status/history');
  },

  async getPublicBackground(): Promise<BackgroundSettingResponse> {
    return apiFetch<BackgroundSettingResponse>('/api/public/background', {
      skipAuthRedirect: true,
      withCsrf: false,
    });
  },

  async getPublicBranding(): Promise<BrandingResponse> {
    return apiFetch<BrandingResponse>('/api/public/branding', {
      skipAuthRedirect: true,
      withCsrf: false,
    });
  },

  async setBranding(panelTitle: string, logoUrl: string): Promise<BrandingResponse> {
    return apiFetch<BrandingResponse>('/api/settings/branding', {
      method: 'PATCH',
      body: { panelTitle, logoUrl },
    });
  },

  async searchIcons(
    query: string,
    library: string,
    limit = 72,
    signal?: AbortSignal,
  ): Promise<IconSearchResponse> {
    const params = new URLSearchParams({ query, library, limit: String(limit) });
    return apiFetch<IconSearchResponse>(`/api/icons/search?${params.toString()}`, { signal });
  },

  async checkFrameEmbedding(
    tagId: string,
    origin: string,
    refresh = false,
  ): Promise<FrameCheckResponse> {
    const params = new URLSearchParams({ origin });
    if (refresh) {
      params.set('refresh', '1');
    }
    return apiFetch<FrameCheckResponse>(
      `/api/tags/${encodeURIComponent(tagId)}/frame-check?${params.toString()}`,
    );
  },

  async uploadLocalIcon(file: File): Promise<LocalIconResponse> {
    const params = new URLSearchParams({ filename: file.name });
    return apiFetch<LocalIconResponse>(`/api/admin/icons/upload?${params.toString()}`, {
      method: 'POST',
      rawBody: file,
      contentType: file.type || 'application/octet-stream',
    });
  },

  async fetchLocalIconCandidates(url: string): Promise<LocalIconCandidatesResponse> {
    return apiFetch<LocalIconCandidatesResponse>('/api/admin/icons/fetch', {
      method: 'POST',
      body: { url },
    });
  },

  async saveLocalIconCandidate(token: string, index: number): Promise<LocalIconResponse> {
    return apiFetch<LocalIconResponse>(
      `/api/admin/icons/candidates/${encodeURIComponent(token)}/${index}`,
      { method: 'POST' },
    );
  },

  async discardLocalIconCandidates(token: string): Promise<void> {
    await apiFetch<void>(`/api/admin/icons/candidates/${encodeURIComponent(token)}`, {
      method: 'DELETE',
    });
  },

  async cleanupLocalIcons(protect: string[] = []): Promise<LocalIconCleanupResponse> {
    return apiFetch<LocalIconCleanupResponse>('/api/admin/icons/cleanup', {
      method: 'POST',
      body: { protect },
    });
  },

  async setBackgroundUrl(backgroundUrl: string): Promise<BackgroundSettingResponse> {
    return apiFetch<BackgroundSettingResponse>('/api/settings/background', {
      method: 'PATCH',
      body: { backgroundUrl },
    });
  },

  async setAlertWebhook(input: AlertSettingsResponse): Promise<AlertSettingsResponse> {
    return apiFetch<AlertSettingsResponse>('/api/settings/alerts', {
      method: 'PATCH',
      body: input,
    });
  },

  async testAlertWebhook(): Promise<{ ok: boolean; status: number | null; error: string | null }> {
    return apiFetch('/api/admin/alerts/test', { method: 'POST' });
  },

  async getAlertLog(): Promise<{ entries: AlertLogEntry[] }> {
    return apiFetch<{ entries: AlertLogEntry[] }>('/api/admin/alerts/log');
  },

  async setLineMode(lineMode: LineMode): Promise<{ lineMode: LineMode }> {
    return apiFetch<{ lineMode: LineMode }>('/api/settings/line-mode', {
      method: 'PATCH',
      body: { lineMode },
    });
  },

  async getContainers(): Promise<ContainerOptionsResponse> {
    return apiFetch<ContainerOptionsResponse>('/api/admin/containers');
  },

  async createTab(input: TagInput): Promise<Tag> {
    return apiFetch<Tag>('/api/admin/tabs', { method: 'POST', body: input });
  },

  async updateTab(id: string, input: TagInput): Promise<Tag> {
    return apiFetch<Tag>(`/api/admin/tabs/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: input,
    });
  },

  async deleteTab(id: string): Promise<void> {
    await apiFetch<void>(`/api/admin/tabs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getTagStatusHistory(id: string): Promise<TagHistoryResponse> {
    return apiFetch<TagHistoryResponse>(
      `/api/admin/tags/${encodeURIComponent(id)}/status-history`,
    );
  },

  async batchTabs(
    payload:
      | { action: 'move'; ids: string[]; groupId: string | null }
      | { action: 'delete'; ids: string[] }
      | { action: 'set-status'; ids: string[]; statusMode: 'none' | 'http' },
  ): Promise<{ tabs: Tag[] }> {
    return apiFetch<{ tabs: Tag[] }>('/api/admin/tabs/batch', {
      method: 'POST',
      body: payload,
    });
  },

  async reorderTabs(ids: string[]): Promise<{ tabs: Tag[] }> {
    return apiFetch<{ tabs: Tag[] }>('/api/admin/tabs/reorder', {
      method: 'POST',
      body: { ids },
    });
  },

  async createGroup(name: string, openMode: OpenMode = 'iframe'): Promise<Group> {
    return apiFetch<Group>('/api/admin/groups', { method: 'POST', body: { name, openMode } });
  },

  async updateGroup(id: string, name: string, openMode?: OpenMode): Promise<Group> {
    return apiFetch<Group>(`/api/admin/groups/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: openMode === undefined ? { name } : { name, openMode },
    });
  },

  async deleteGroup(id: string): Promise<void> {
    await apiFetch<void>(`/api/admin/groups/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async reorderGroups(ids: string[]): Promise<{ groups: Group[] }> {
    return apiFetch<{ groups: Group[] }>('/api/admin/groups/reorder', {
      method: 'POST',
      body: { ids },
    });
  },

  async getBackup(): Promise<BackupBundle> {
    return apiFetch<BackupBundle>('/api/admin/backup');
  },

  async restoreBackup(
    bundle: BackupBundle,
    mode: BackupRestoreMode = 'replace',
  ): Promise<{ ok: true }> {
    return apiFetch<{ ok: true }>('/api/admin/backup/restore', {
      method: 'POST',
      body: { bundle, mode },
    });
  },
};
