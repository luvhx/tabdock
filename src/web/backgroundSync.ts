import { api } from './api';
import { normalizeBackgroundUrl, setCustomBackground, useTheme } from './theme';

const BACKGROUND_SYNC_KEY = 'tabquay.background.v1';
const LEGACY_BACKGROUND_SYNC_KEY = 'tabdock.background.v1';

function isSynced(): boolean {
  try {
    const value = window.localStorage.getItem(BACKGROUND_SYNC_KEY);
    if (value !== null) {
      return value === '1';
    }
    const legacyValue = window.localStorage.getItem(LEGACY_BACKGROUND_SYNC_KEY);
    if (legacyValue !== null) {
      window.localStorage.setItem(BACKGROUND_SYNC_KEY, legacyValue);
      window.localStorage.removeItem(LEGACY_BACKGROUND_SYNC_KEY);
      return legacyValue === '1';
    }
    return false;
  } catch {
    return false;
  }
}

export function markBackgroundSynced(): void {
  try {
    window.localStorage.setItem(BACKGROUND_SYNC_KEY, '1');
    window.localStorage.removeItem(LEGACY_BACKGROUND_SYNC_KEY);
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
