import { describe, expect, it } from 'vitest';
import { formatUsd } from '../src/webview/lib/formatUsd';

describe('formatUsd', () => {
  const examples: Array<[number, string]> = [
    [0, '$0.00'],
    [0.5, '$0.50'],
    [1, '$1.00'],
    [12.345, '$12.35'],
    [0.0023, '$0.0023'],
    [0.01, '$0.01'],
  ];

  it.each(examples)('formats %s as %s', (amount, expected) => {
    expect(formatUsd(amount)).toBe(expected);
  });
});
