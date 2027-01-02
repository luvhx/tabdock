import { ref, watch } from 'vue';

const STORAGE_KEY = 'tabquay.floatingWindow.persist.v1';

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export const persistFloatingWindows = ref(readPreference());

watch(persistFloatingWindows, (value) => {
  try {
    if (value) {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore unavailable local storage.
  }
});
