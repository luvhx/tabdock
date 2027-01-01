import { api } from './api';
import { normalizeBackgroundUrl, setCustomBackground, useTheme } from './theme';

const BACKGROUND_SYNC_KEY = 'tabdock.background.v1';

function isSynced(): boolean {
  try {
    return window.localStorage.getItem(BACKGROUND_SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

export function markBackgroundSynced(): void {
  try {
    window.localStorage.setItem(BACKGROUND_SYNC_KEY, '1');
  } catch {
    // Local storage is only used for migration and anti-flash behavior.
  }
}

export async function syncPublicBackground(serverUrl: string): Promise<void> {
  const { theme } = useTheme();
  const normalized = normalizeBackgroundUrl(serverUrl) ?? '';
  if (normalized) {
    if (theme.backgroundUrl !== normalized) {
      setCustomBackground(normalized);
    }
    markBackgroundSynced();
    return;
  }
  if (isSynced() && theme.backgroundUrl) {
    setCustomBackground('');
  }
}

export async function syncServerBackground(serverUrl: string): Promise<void> {
  const { theme } = useTheme();
  const normalized = normalizeBackgroundUrl(serverUrl) ?? '';
  if (normalized) {
    if (theme.backgroundUrl !== normalized) {
      setCustomBackground(normalized);
    }
    markBackgroundSynced();
    return;
  }

  if (theme.backgroundUrl) {
    if (!isSynced()) {
      try {
        const response = await api.setBackgroundUrl(theme.backgroundUrl);
        if (response.backgroundUrl !== theme.backgroundUrl) {
          setCustomBackground(response.backgroundUrl);
        }
        markBackgroundSynced();
      } catch {
        // Keep the legacy local background and retry on the next page load.
      }
      return;
    }
    setCustomBackground('');
    return;
  }

  markBackgroundSynced();
}
