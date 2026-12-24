import type { SamplerStats, SmokeRunSnapshot, TransactionStats } from '../../daemon/types';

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

export function samplerFailureCount(
  sampler: Pick<SamplerStats, 'samples' | 'jmeterErrors' | 'softFailures'>,
): number {
  return Math.min(Math.max(sampler.samples, 0), Math.max(sampler.jmeterErrors + sampler.softFailures, 0));
}

function transactionFailureCount(transaction: Pick<TransactionStats, 'samples' | 'failed'>): number {
  return Math.min(Math.max(transaction.failed, 0), Math.max(transaction.samples, 0));
}

export function smokeFailureCount(
  run: Pick<SmokeRunSnapshot, 'samples' | 'errorRate' | 'samplers'>,
): number {
  if (run.samplers.length === 0) return Math.round(run.errorRate * run.samples);
  return run.samplers.reduce((count, sampler) => count + samplerFailureCount(sampler), 0);
}

export function smokeHasFailures(
  run: Pick<SmokeRunSnapshot, 'samples' | 'errorRate' | 'samplers' | 'hasTransactionFailures' | 'transactions'>,
): boolean {
  return smokeFailureCount(run) > 0
    || run.hasTransactionFailures
    || run.transactions.some((transaction) => transaction.failed > 0);
}

export function smokeResultLine(
  run: Pick<
    SmokeRunSnapshot,
    'samples' | 'errorRate' | 'samplers' | 'hasTransactionFailures' | 'transactions' | 'stopped' | 'timedOut'
  >,
): string {
  const failures = smokeFailureCount(run);
  const failedTransactions = run.transactions.reduce(
    (count, transaction) => count + transactionFailureCount(transaction),
    0,
  );
  const transactionRuns = run.transactions.reduce((count, transaction) => count + transaction.samples, 0);
  const result = failures > 0
    ? `${failures} of ${run.samples} requests failed`
    : failedTransactions > 0
      ? `${failedTransactions} of ${transactionRuns} transaction runs failed`
      : run.hasTransactionFailures
        ? 'A transaction failed'
        : `All ${run.samples} requests passed`;
  return `${result}${run.stopped ? ' · Stopped' : ''}${run.timedOut ? ' · Timed out' : ''}`;
}

export function smokeFollowUpMessage(
  run: Pick<
    SmokeRunSnapshot,
    'planName' | 'samples' | 'errorRate' | 'samplers' | 'hasTransactionFailures' | 'transactions'
  >,
): string {
  const planName = run.planName.trim() || 'Test plan';
  const requestFailureCount = smokeFailureCount(run);
  const failedRequests = sortSmokeSamplers(run.samplers)
    .filter((sampler) => samplerFailureCount(sampler) > 0)
    .slice(0, 5)
    .map((sampler) => {
      const label = sampler.label.trim();
      const details = [sampler.responseCode.trim(), sampler.firstAssertionMessage.trim()]
        .filter(Boolean)
        .join(': ');
      return [label, details ? `(${details})` : ''].filter(Boolean).join(' ');
    })
    .filter(Boolean);

  const failedTransactions = run.transactions
    .filter((transaction) => transactionFailureCount(transaction) > 0)
    .map((transaction) => {
      const label = transaction.label.trim();
      const details = `(${transactionFailureCount(transaction)} of ${transaction.samples} failed)`;
      return [label, details].filter(Boolean).join(' ');
    });
  const transactions = failedTransactions.length > 0
    ? failedTransactions.join('; ')
    : 'details unavailable';
  const sections: string[] = [];
  if (requestFailureCount > 0) {
    sections.push(`Failed requests: ${failedRequests.length > 0 ? failedRequests.join('; ') : 'details unavailable'}`);
  }
  if (run.hasTransactionFailures || failedTransactions.length > 0 || sections.length === 0) {
    sections.push(`Failed transactions: ${transactions}`);
  }
  return `Why did the smoke run of "${planName}" fail? ${sections.join('. ')}. Look at these and suggest fixes.`;
}

export function sortSmokeSamplers(samplers: SamplerStats[]): SamplerStats[] {
  return [...samplers].sort((left, right) => {
    const leftFailed = samplerFailureCount(left) > 0;
    const rightFailed = samplerFailureCount(right) > 0;
    if (leftFailed !== rightFailed) return leftFailed ? -1 : 1;
    return samplerLatency(right) - samplerLatency(left);
  });
}
