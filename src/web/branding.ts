import { reactive, readonly } from 'vue';
import type { BrandingResponse } from './types';

export const DEFAULT_PANEL_TITLE = 'TabQuay';
export const DEFAULT_LOGO_URL = '/logo.png';

const state = reactive<BrandingResponse>({
  panelTitle: DEFAULT_PANEL_TITLE,
  logoUrl: DEFAULT_LOGO_URL,
});

function setBranding(next: BrandingResponse): void {
  state.panelTitle = next.panelTitle.trim() || DEFAULT_PANEL_TITLE;
  state.logoUrl = next.logoUrl.trim() || DEFAULT_LOGO_URL;
}

export function useBranding() {
  return { branding: readonly(state), setBranding };
}

export function normalizeLogoUrlInput(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return '';
  }
  if (trimmed.length > 2048) {
    return null;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}
