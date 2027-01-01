import { onBeforeUnmount, ref, type Ref } from 'vue';

export interface SortableDragContext {
  container: HTMLElement;
  ids: string[];
}

interface SortableDragOptions {
  container?: Ref<HTMLElement | null>;
  ids?: () => string[];
  itemSelector?: string;
  disabled?: () => boolean;
  onReorder: (ids: string[]) => void | Promise<void>;
}

export function useSortableDrag(options: SortableDragOptions) {
  const draggingId = ref<string | null>(null);
  const overId = ref<string | null>(null);
  let sourceIndex = -1;
  let activeContainer: HTMLElement | null = null;
  let activeIds: string[] = [];
  let ghost: HTMLElement | null = null;
  let ghostOffsetX = 0;
  let ghostOffsetY = 0;

  function isDisabled(): boolean {
    return options.disabled?.() ?? false;
  }

  function selector(): string {
    return options.itemSelector ?? '[data-sort-id]';
  }

  function itemElements(container: HTMLElement | null = activeContainer): HTMLElement[] {
    return Array.from(container?.querySelectorAll<HTMLElement>(selector()) ?? []);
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

  function placeGhost(clientX: number, clientY: number): void {
    if (!ghost) {
      return;
    }
    ghost.style.transform = `translate(${clientX - ghostOffsetX}px, ${clientY - ghostOffsetY}px) scale(1.015)`;
  }

  function createGhost(source: HTMLElement, clientX: number, clientY: number): void {
    const rect = source.getBoundingClientRect();
    ghostOffsetX = clientX - rect.left;
    ghostOffsetY = clientY - rect.top;
    ghost = source.cloneNode(true) as HTMLElement;
    ghost.classList.remove('is-dragging', 'is-drop-target');
    ghost.classList.add('sort-drag-ghost');
    ghost.removeAttribute('data-group-sort-id');
    ghost.removeAttribute('data-tag-sort-id');
    ghost.removeAttribute('data-sort-id');
    ghost.removeAttribute('id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    document.body.appendChild(ghost);
    placeGhost(clientX, clientY);
  }

  function removeGhost(): void {
    ghost?.remove();
    ghost = null;
  }

  function cleanup(): void {
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
    window.removeEventListener('keydown', handleEscape);
    window.removeEventListener('blur', handleWindowBlur);
    removeGhost();
    document.body.classList.remove('is-sort-dragging');
    draggingId.value = null;
    overId.value = null;
    sourceIndex = -1;
    activeContainer = null;
    activeIds = [];
  }

  function handleMove(event: PointerEvent): void {
    if (!draggingId.value) {
      return;
    }
    event.preventDefault();
    placeGhost(event.clientX, event.clientY);
    const index = targetIndexAt(event.clientY);
    if (index === null) {
      return;
    }
    overId.value = activeIds[index] ?? null;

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
    const ids = [...activeIds];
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

  function start(
    event: PointerEvent,
    index: number,
    context?: SortableDragContext,
  ): void {
    if (isDisabled() || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    const container = context?.container ?? options.container?.value ?? null;
    const ids = context?.ids ?? options.ids?.() ?? [];
    const id = ids[index];
    if (!container || !id) {
      return;
    }

    event.preventDefault();
    const source =
      (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>(selector()) ?? null;
    sourceIndex = index;
    activeContainer = container;
    activeIds = [...ids];
    draggingId.value = id;
    overId.value = id;
    if (source) {
      createGhost(source, event.clientX, event.clientY);
    }
    document.body.classList.add('is-sort-dragging');
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('keydown', handleEscape);
    window.addEventListener('blur', handleWindowBlur);
  }

  function onKeydown(
    event: KeyboardEvent,
    index: number,
    context?: SortableDragContext,
  ): void {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || isDisabled()) {
      return;
    }
    const target = index + (event.key === 'ArrowUp' ? -1 : 1);
    const ids = context?.ids ?? options.ids?.() ?? [];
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
