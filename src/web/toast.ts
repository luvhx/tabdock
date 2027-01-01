import { ref } from 'vue';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

export const toastMessages = ref<ToastMessage[]>([]);
let nextToastId = 0;

export function showToast(
  message: string,
  tone: ToastTone = 'success',
  duration = 2200,
): void {
  const id = ++nextToastId;
  toastMessages.value = [...toastMessages.value, { id, message, tone }];
  window.setTimeout(() => {
    toastMessages.value = toastMessages.value.filter((item) => item.id !== id);
  }, duration);
}
