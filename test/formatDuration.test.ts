import { describe, expect, it } from 'vitest';
import { formatDuration } from '../src/webview/lib/formatDuration';

describe('formatDuration', () => {
  const examples: Array<[number, string]> = [
    [45, '45 s'],
    [120, '2 min'],
    [150, '2 min 30 s'],
    [3600, '1 h'],
    [3900, '1 h 5 min'],
    [0, '0 s'],
    [3630, '1 h 30 s'],
    [3661, '1 h 1 min'],
    [7322, '2 h 2 min'],
  ];

  it.each(examples)('formats %s seconds as %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});
