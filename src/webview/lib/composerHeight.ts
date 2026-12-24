export const COMPOSER_MIN_HEIGHT = 44;
export const COMPOSER_AUTO_MAX_HEIGHT = 180;

export function composerMaxHeight(viewportHeight: number, availableHeight?: number): number {
  const viewportMaximum = Math.max(COMPOSER_MIN_HEIGHT, Math.round(viewportHeight * 0.5));
  if (availableHeight === undefined || !Number.isFinite(availableHeight)) return viewportMaximum;
  return Math.max(0, Math.min(viewportMaximum, Math.floor(availableHeight)));
}

export function clampComposerHeight(
  height: number,
  viewportHeight: number,
  availableHeight?: number,
): number {
  const maximum = composerMaxHeight(viewportHeight, availableHeight);
  const minimum = Math.min(COMPOSER_MIN_HEIGHT, maximum);
  return Math.min(maximum, Math.max(minimum, Math.round(height)));
}
