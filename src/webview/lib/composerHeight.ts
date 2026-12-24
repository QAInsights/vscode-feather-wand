export const COMPOSER_MIN_HEIGHT = 44;
export const COMPOSER_AUTO_MAX_HEIGHT = 180;

export function composerMaxHeight(viewportHeight: number): number {
  return Math.max(COMPOSER_MIN_HEIGHT, Math.round(viewportHeight * 0.5));
}

export function clampComposerHeight(height: number, viewportHeight: number): number {
  return Math.min(composerMaxHeight(viewportHeight), Math.max(COMPOSER_MIN_HEIGHT, Math.round(height)));
}
