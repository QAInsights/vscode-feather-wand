import { describe, expect, it } from 'vitest';
import { preflightSeverityLabel, preflightSummaryLabel } from '../src/webview/lib/preflight';

describe('preflightSummaryLabel', () => {
  const examples: Array<[number, string]> = [
    [0, 'Preflight check found 0 problems'],
    [1, 'Preflight check found 1 problem'],
    [4, 'Preflight check found 4 problems'],
  ];

  it.each(examples)('labels %s findings', (count, expected) => {
    expect(preflightSummaryLabel(count)).toBe(expected);
  });
});

describe('preflightSeverityLabel', () => {
  it('labels unverified findings', () => {
    expect(preflightSeverityLabel('NOT_VERIFIED')).toBe('Not verified');
  });

  it('omits warning labels', () => {
    expect(preflightSeverityLabel('WARNING')).toBeNull();
  });
});
