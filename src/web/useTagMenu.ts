import { onBeforeUnmount, ref } from 'vue';
import type { Tag } from './types';

export interface TagMenuState {
  tag: Tag;
  x: number;
  y: number;
}

interface PressState {
  tag: Tag;
  pointerId: number;
  startX: number;
  startY: number;
  timer: number;
  triggered: boolean;
}

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 8;
const CLICK_SUPPRESS_MS = 700;

export function useTagMenu() {
  const menu = ref<TagMenuState | null>(null);
  let press: PressState | null = null;
  let suppressClickUntil = 0;

  function openMenu(tag: Tag, x: number, y: number): void {
    menu.value = { tag, x, y };
  }

  function closeMenu(): void {
    menu.value = null;
  }

  function removePressListeners(): void {
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
    window.removeEventListener('scroll', cancelPress, true);
  }

  function cancelPress(): void {
    if (press) {
      window.clearTimeout(press.timer);
      press = null;
    }
    removePressListeners();
  }

  function handlePointerMove(event: PointerEvent): void {
    if (!press || press.pointerId !== event.pointerId) {
      return;
    }
    const distance = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);
    if (distance > MOVE_TOLERANCE) {
      cancelPress();
    }
  }

  function handlePointerUp(event: PointerEvent): void {
    if (!press || press.pointerId !== event.pointerId) {
      return;
    }
    cancelPress();
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (!press || press.pointerId !== event.pointerId) {
      return;
    }
    cancelPress();
  }

  function onContextMenu(event: MouseEvent, tag: Tag): void {
    event.preventDefault();
    cancelPress();
    openMenu(tag, event.clientX, event.clientY);
  }

  function onPointerDown(event: PointerEvent, tag: Tag): void {
    if (event.pointerType === 'mouse' || (event.isPrimary === false && event.pointerType !== 'pen')) {
      return;
    }
    cancelPress();
    const timer = window.setTimeout(() => {
      if (!press || press.tag.id !== tag.id) {
        return;
      }
      press.triggered = true;
      suppressClickUntil = Date.now() + CLICK_SUPPRESS_MS;
      openMenu(tag, press.startX, press.startY);
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    }, LONG_PRESS_MS);
    press = {
      tag,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      timer,
      triggered: false,
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('scroll', cancelPress, true);
  }

  function onKeydown(event: KeyboardEvent, tag: Tag): void {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) {
      return;
    }
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    if (!rect) {
      openMenu(tag, window.innerWidth / 2, window.innerHeight / 2);
      return;
    }
    openMenu(tag, rect.left + 20, rect.top + Math.min(rect.height, 48));
  }

  function consumeClick(): boolean {
    return Date.now() < suppressClickUntil;
  }

  onBeforeUnmount(cancelPress);

  return {
    menu,
    openMenu,
    closeMenu,
    onContextMenu,
    onPointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerCancel,
    onKeydown,
    consumeClick,
  };
}
