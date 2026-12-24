import { useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

export function nextMenuIndex(currentIndex: number, delta: 1 | -1, enabledItems: boolean[]): number {
  if (enabledItems.length === 0 || !enabledItems.some(Boolean)) return -1;
  const startIndex =
    currentIndex >= 0 && currentIndex < enabledItems.length
      ? currentIndex
      : delta > 0
        ? -1
        : 0;

  for (let step = 1; step <= enabledItems.length; step += 1) {
    const index = (startIndex + delta * step + enabledItems.length) % enabledItems.length;
    if (enabledItems[index]) return index;
  }

  return -1;
}

export function useMenuKeyboard(
  isOpen: boolean,
  onClose: () => void,
  openKey?: string | number | null,
) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled]):not([aria-disabled="true"])')
      ?.focus();
  }, [isOpen, openKey]);

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      triggerRef.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      onClose();
      return;
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }

    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    const enabledItems = items.map((item) => !item.disabled && item.getAttribute('aria-disabled') !== 'true');
    const firstEnabled = enabledItems.findIndex(Boolean);
    const lastEnabled = enabledItems.lastIndexOf(true);
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === 'Home'
      ? firstEnabled
      : event.key === 'End'
        ? lastEnabled
        : nextMenuIndex(currentIndex, event.key === 'ArrowDown' ? 1 : -1, enabledItems);

    if (nextIndex < 0) return;
    event.preventDefault();
    items[nextIndex].focus();
  };

  const onTriggerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    onOpen: () => void,
  ) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    onOpen();
  };

  return { menuRef, triggerRef, onMenuKeyDown, onTriggerKeyDown };
}
