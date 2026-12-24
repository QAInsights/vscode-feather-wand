import { describe, expect, it } from 'vitest';
import type { SamplerStats, SmokeRunSnapshot } from '../src/daemon/types';
import { latencySummary, samplerLatency } from '../src/webview/lib/smokeLatency';

const run = (samples: number, latency: SmokeRunSnapshot['latency']) =>
  ({ samples, latency }) as SmokeRunSnapshot;

const sampler = (samples: number, latency: SamplerStats['latency']) =>
  ({ samples, latency }) as SamplerStats;

describe('smoke latency summaries', () => {
  it('does not present an estimated five-sample maximum as p99', () => {
    expect(latencySummary(run(5, { p50Ms: 20, p95Ms: 80, p99Ms: 90, maxMs: 90 }))).toEqual([
      { label: 'Median', ms: 20 },
      { label: 'Slowest', ms: 90 },
    ]);
  });

  it('shows p95 for 50 samples but not p99', () => {
    expect(latencySummary(run(50, { medianMs: 20, p95Ms: 80, p99Ms: 90, maxMs: 100 }))).toEqual([
      { label: 'Median', ms: 20 },
      { label: 'p95', ms: 80 },
      { label: 'Slowest', ms: 100 },
    ]);
  });

  it('shows p95 and p99 for 200 samples', () => {
    expect(latencySummary(run(200, { p50Ms: 20, p95Ms: 80, p99Ms: 90, maxMs: 100 }))).toEqual([
      { label: 'Median', ms: 20 },
      { label: 'p95', ms: 80 },
      { label: 'p99', ms: 90 },
      { label: 'Slowest', ms: 100 },
    ]);
  });

  it('omits estimated percentiles', () => {
    expect(latencySummary(run(200, { medianMs: 20, p95Ms: 80, p99Ms: 90, maxMs: 100, estimated: true })))
      .toEqual([{ label: 'Median', ms: 20 }, { label: 'Slowest', ms: 100 }]);
  });

  it('uses p95 bars only when enough samples are available', () => {
    expect(samplerLatency(sampler(5, { medianMs: 20, maxMs: 90, p95Ms: 80 }))).toBe(90);
    expect(samplerLatency(sampler(50, { medianMs: 20, maxMs: 90, p95Ms: 80 }))).toBe(80);
    expect(samplerLatency(sampler(50, { medianMs: 20, maxMs: 90 }))).toBe(90);
  });
});
