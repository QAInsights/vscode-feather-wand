import type { SamplerStats, SmokeRunSnapshot } from '../../daemon/types';

export interface LatencySummaryItem {
  label: string;
  ms: number | undefined;
}

export function latencySummary(run: Pick<SmokeRunSnapshot, 'samples' | 'latency'>): LatencySummaryItem[] {
  const summary: LatencySummaryItem[] = [
    { label: 'Median', ms: run.latency.p50Ms ?? run.latency.medianMs },
  ];
  if (run.samples >= 20 && !run.latency.estimated && run.latency.p95Ms !== undefined) {
    summary.push({ label: 'p95', ms: run.latency.p95Ms });
  }
  if (run.samples >= 100 && !run.latency.estimated && run.latency.p99Ms !== undefined) {
    summary.push({ label: 'p99', ms: run.latency.p99Ms });
  }
  if (run.latency.maxMs !== undefined) {
    summary.push({ label: 'Slowest', ms: run.latency.maxMs });
  }
  return summary;
}

export function samplerLatency(sampler: Pick<SamplerStats, 'samples' | 'latency'>): number {
  return sampler.samples >= 20 && sampler.latency.p95Ms !== undefined
    ? sampler.latency.p95Ms
    : sampler.latency.maxMs ?? sampler.latency.medianMs ?? 0;
}
