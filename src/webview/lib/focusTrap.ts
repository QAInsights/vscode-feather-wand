export const FOCUSABLE_SELECTOR =
  'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => {
    if (element.matches(':disabled') || element.closest('[hidden], [aria-hidden="true"]')) {
      return false;
    }
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

export function nextFocusIndex(count: number, current: number, shift: boolean): number {
  if (count <= 0) return -1;
  if (current === -1) return shift ? count - 1 : 0;
  return (current + (shift ? -1 : 1) + count) % count;
}
