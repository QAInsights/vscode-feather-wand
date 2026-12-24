import { describe, expect, it } from 'vitest';
import { normalizeJmxFilename, suggestDefaultJmxName } from '../src/utils/newTestPlan';

describe('newTestPlan helpers', () => {
  it('suggests test-plan.jmx when directory is empty or has no conflict', () => {
    expect(suggestDefaultJmxName([])).toBe('test-plan.jmx');
    expect(suggestDefaultJmxName(['checkout.jmx', 'README.md'])).toBe('test-plan.jmx');
  });

  it('increments default filename on case-insensitive collisions', () => {
    expect(suggestDefaultJmxName(['test-plan.jmx'])).toBe('test-plan-2.jmx');
    expect(suggestDefaultJmxName(['TEST-PLAN.JMX', 'test-plan-2.jmx'])).toBe('test-plan-3.jmx');
  });

  it('normalizes valid filenames and auto-appends .jmx', () => {
    expect(normalizeJmxFilename('checkout-load')).toEqual({ ok: true, filename: 'checkout-load.jmx' });
    expect(normalizeJmxFilename('  api-smoke.jmx  ')).toEqual({ ok: true, filename: 'api-smoke.jmx' });
    expect(normalizeJmxFilename('OrderFlow.JMX')).toEqual({ ok: true, filename: 'OrderFlow.jmx' });
  });

  it('rejects empty, bare extension, path separators, traversal, and invalid chars', () => {
    expect(normalizeJmxFilename('').ok).toBe(false);
    expect(normalizeJmxFilename('   ').ok).toBe(false);
    expect(normalizeJmxFilename('.jmx').ok).toBe(false);
    expect(normalizeJmxFilename('sub/plan.jmx').ok).toBe(false);
    expect(normalizeJmxFilename('sub\\plan.jmx').ok).toBe(false);
    expect(normalizeJmxFilename('../escape.jmx').ok).toBe(false);
    expect(normalizeJmxFilename('..').ok).toBe(false);
    expect(normalizeJmxFilename('bad:name.jmx').ok).toBe(false);
  });
});
