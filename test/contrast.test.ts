import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/webview/styles/h3-theme.css'), 'utf8');
const statusNames = ['success', 'warn', 'danger', 'info'] as const;
type StatusName = (typeof statusNames)[number];
type Palette = Record<StatusName, string>;

function readPalette(selector: string): Palette {
  const selectorIndex = css.indexOf(selector);
  expect(selectorIndex, `missing ${selector} color block`).toBeGreaterThanOrEqual(0);
  const blockStart = css.indexOf('{', selectorIndex);
  const blockEnd = css.indexOf('}', blockStart);
  const block = css.slice(blockStart + 1, blockEnd);

  return Object.fromEntries(
    statusNames.map((name) => {
      const match = block.match(new RegExp(`--fw-${name}-fg:\\s*(#[\\da-f]{6})\\s*;`, 'i'));
      expect(match, `missing literal --fw-${name}-fg in ${selector}`).not.toBeNull();
      return [name, match?.[1] ?? ''];
    }),
  ) as Palette;
}

function rgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(first: string, second: string): number {
  const luminances = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

function softBackground(foreground: string, background: string): string {
  const fg = rgb(foreground);
  const bg = rgb(background);
  const channels = fg.map((channel, index) => Math.round(channel * 0.16 + bg[index] * 0.84));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function expectReadable(palette: Palette, backgrounds: string[]) {
  for (const name of statusNames) {
    const foreground = palette[name];
    for (const background of backgrounds) {
      expect(contrastRatio(foreground, background), `${name} on ${background}`).toBeGreaterThanOrEqual(4.5);
      const soft = softBackground(foreground, background);
      expect(contrastRatio(foreground, soft), `${name} on ${soft}`).toBeGreaterThanOrEqual(4.5);
    }
  }
}

describe('status text contrast', () => {
  it('meets WCAG contrast in light modern themes and soft status backgrounds', () => {
    expectReadable(readPalette('body.vscode-light'), ['#ffffff', '#f8f8f8']);
  });

  it('meets WCAG contrast in dark modern themes and soft status backgrounds', () => {
    expectReadable(readPalette('body.vscode-dark'), ['#1f1f1f', '#181818', '#202020']);
  });
});
