import { onBeforeUnmount, ref, type Ref } from 'vue';

interface SortableDragOptions {
  container: Ref<HTMLElement | null>;
  ids: () => string[];
  disabled?: () => boolean;
  onReorder: (ids: string[]) => void | Promise<void>;
}

export function useSortableDrag(options: SortableDragOptions) {
  const draggingId = ref<string | null>(null);
  const overId = ref<string | null>(null);
  let sourceIndex = -1;

  function isDisabled(): boolean {
    return options.disabled?.() ?? false;
  }

  function itemElements(): HTMLElement[] {
    return Array.from(
      options.container.value?.querySelectorAll<HTMLElement>('[data-sort-id]') ?? [],
    );
  }

  function targetIndexAt(clientY: number): number | null {
    const elements = itemElements();
    if (!elements.length) {
      return null;
    }

    let nearestIndex = -1;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < elements.length; index += 1) {
      const rect = elements[index]!.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return index;
      }
      const distance = Math.abs(clientY - (rect.top + rect.bottom) / 2);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }
    return nearestIndex;
  }

  function cleanup(): void {
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
    window.removeEventListener('keydown', handleEscape);
    window.removeEventListener('blur', handleWindowBlur);
    document.body.classList.remove('is-sort-dragging');
    draggingId.value = null;
    overId.value = null;
    sourceIndex = -1;
  }

  function handleMove(event: PointerEvent): void {
    if (!draggingId.value) {
      return;
    }
    event.preventDefault();
    const index = targetIndexAt(event.clientY);
    if (index === null) {
      return;
    }
    overId.value = options.ids()[index] ?? null;

    const edge = 90;
    if (event.clientY < edge) {
      window.scrollBy({ top: -14 });
    } else if (event.clientY > window.innerHeight - edge) {
      window.scrollBy({ top: 14 });
    }
  }

  function finish(commit: boolean): void {
    const from = sourceIndex;
    const targetId = overId.value;
    const ids = options.ids();
    cleanup();
    if (!commit || from < 0 || !targetId) {
      return;
    }

    const target = ids.indexOf(targetId);
    if (target < 0 || target === from) {
      return;
    }
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    if (!moved) {
      return;
    }
    next.splice(target, 0, moved);
    void options.onReorder(next);
  }

  function handleUp(): void {
    finish(true);
  }

  function handleCancel(): void {
    finish(false);
  }

  function handleEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      finish(false);
    }
  }

  function handleWindowBlur(): void {
    finish(false);
  }

  function start(event: PointerEvent, index: number): void {
    if (isDisabled() || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    event.preventDefault();
    const id = options.ids()[index];
    if (!id) {
      return;
    }
    sourceIndex = index;
    draggingId.value = id;
    overId.value = id;
    document.body.classList.add('is-sort-dragging');
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('keydown', handleEscape);
    window.addEventListener('blur', handleWindowBlur);
  }

  function onKeydown(event: KeyboardEvent, index: number): void {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || isDisabled()) {
      return;
    }
    const target = index + (event.key === 'ArrowUp' ? -1 : 1);
    const ids = options.ids();
    if (target < 0 || target >= ids.length) {
      return;
    }
    event.preventDefault();
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    if (!moved) {
      return;
    }
    next.splice(target, 0, moved);
    void options.onReorder(next);
  }

  onBeforeUnmount(cleanup);

  return { draggingId, overId, start, onKeydown };
}
