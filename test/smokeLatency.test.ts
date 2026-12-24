import { describe, expect, it } from 'vitest';
import type { SamplerStats, SmokeRunSnapshot } from '../src/daemon/types';
import {
  latencySummary,
  samplerLatency,
  smokeFollowUpMessage,
  smokeHasFailures,
  smokeResultLine,
  sortSmokeSamplers,
} from '../src/webview/lib/smokeLatency';

const run = (samples: number, latency: SmokeRunSnapshot['latency']) =>
  ({ samples, latency }) as SmokeRunSnapshot;

const sampler = (samples: number, latency: SamplerStats['latency']) =>
  ({ samples, latency }) as SamplerStats;

const smokeRun = (overrides: Partial<SmokeRunSnapshot> = {}): SmokeRunSnapshot => ({
  runId: 'smoke-1',
  source: 'manual',
  startedAt: null,
  planName: 'Checkout',
  samples: 10,
  usersStarted: 1,
  peakActiveThreads: 1,
  jmeterErrors: 0,
  softFailures: 0,
  errorRate: 0,
  timedOut: false,
  stopped: false,
  hasTransactionFailures: false,
  latency: {},
  samplers: [],
  topFailures: [],
  transactions: [],
  ...overrides,
});

const resultSampler = (
  label: string,
  samples: number,
  latencyMs: number,
  jmeterErrors = 0,
  softFailures = 0,
): SamplerStats => ({
  label,
  samples,
  jmeterErrors,
  softFailures,
  responseCode: '200',
  firstAssertionMessage: '',
  latency: { medianMs: latencyMs, maxMs: latencyMs },
});

const transaction = (label: string, samples: number, failed: number) => ({
  label,
  samples,
  failed,
  latency: {},
});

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

describe('smoke result summaries', () => {
  it('reports all requests passed when no sampler failed', () => {
    expect(smokeResultLine(smokeRun())).toBe('All 10 requests passed');
  });

  it('caps failure counts at each sampler sample count', () => {
    const run = smokeRun({
      samples: 12,
      samplers: [
        resultSampler('Login', 4, 90, 3, 4),
        resultSampler('Catalog', 8, 30, 2, 1),
      ],
    });
    expect(smokeResultLine(run)).toBe('7 of 12 requests failed');
  });

  it('falls back to the rounded error rate when sampler stats are empty', () => {
    expect(smokeResultLine(smokeRun({ samples: 11, errorRate: 0.27 })))
      .toBe('3 of 11 requests failed');
  });

  it('counts failed transaction runs and caps each transaction at its sample count', () => {
    expect(smokeResultLine(smokeRun({
      transactions: [
        transaction('Checkout', 4, 7),
        transaction('Search', 6, 2),
      ],
    }))).toBe('6 of 10 transaction runs failed');
  });

  it('reports an unspecified transaction failure when no transaction stats are available', () => {
    expect(smokeResultLine(smokeRun({ hasTransactionFailures: true })))
      .toBe('A transaction failed');
  });

  it('keeps request failures ahead of transaction failures in the result line', () => {
    expect(smokeResultLine(smokeRun({
      samplers: [resultSampler('Login', 10, 90, 1)],
      transactions: [transaction('Checkout', 1, 1)],
    }))).toBe('1 of 10 requests failed');
  });

  it('appends stopped and timed out statuses', () => {
    expect(smokeResultLine(smokeRun({ stopped: true })))
      .toBe('All 10 requests passed · Stopped');
    expect(smokeResultLine(smokeRun({ timedOut: true })))
      .toBe('All 10 requests passed · Timed out');
  });
});

describe('smoke failure detection', () => {
  it('detects request and transaction failures', () => {
    expect(smokeHasFailures(smokeRun())).toBe(false);
    expect(smokeHasFailures(smokeRun({ samplers: [resultSampler('Login', 10, 90, 1)] }))).toBe(true);
    expect(smokeHasFailures(smokeRun({ hasTransactionFailures: true }))).toBe(true);
    expect(smokeHasFailures(smokeRun({ transactions: [transaction('Checkout', 4, 1)] }))).toBe(true);
  });
});

describe('smoke follow-up prompts', () => {
  it('uses the failed samplers sorted by latency and caps the list at five', () => {
    const slowFail = {
      ...resultSampler('Slow fail', 10, 500, 1, 1),
      responseCode: '502',
      firstAssertionMessage: 'Bad gateway',
    };
    const samplers = [
      resultSampler('Fast fail', 10, 50, 1),
      slowFail,
      resultSampler('Passed', 10, 1000),
      resultSampler('Fail 4', 10, 400, 1),
      resultSampler('Fail 3', 10, 300, 1),
      resultSampler('Fail 2', 10, 200, 1),
      resultSampler('Fail 5', 10, 100, 1),
    ];
    expect(smokeFollowUpMessage(smokeRun({ planName: 'Checkout A', samplers }))).toBe(
      'Why did the smoke run of "Checkout A" fail? Failed requests: Slow fail (502: Bad gateway); Fail 4 (200); Fail 3 (200); Fail 2 (200); Fail 5 (200). Look at these and suggest fixes.',
    );
  });

  it('omits missing response codes and assertion messages cleanly', () => {
    const first = {
      ...resultSampler('GET /products', 5, 90, 1),
      firstAssertionMessage: '',
    };
    const second = {
      ...resultSampler('GET /cart', 5, 80, 1),
      responseCode: '',
      firstAssertionMessage: 'Request timed out',
    };
    expect(smokeFollowUpMessage(smokeRun({ samplers: [first, second] }))).toBe(
      'Why did the smoke run of "Checkout" fail? Failed requests: GET /products (200); GET /cart (Request timed out). Look at these and suggest fixes.',
    );
  });

  it('lists failed transactions when request samplers passed', () => {
    expect(smokeFollowUpMessage(smokeRun({
      transactions: [
        transaction('Checkout', 4, 1),
        transaction('Search', 6, 0),
      ],
    }))).toBe(
      'Why did the smoke run of "Checkout" fail? Failed transactions: Checkout (1 of 4 failed). Look at these and suggest fixes.',
    );
  });

  it('includes both failed request and transaction lists', () => {
    const failedRequest = {
      ...resultSampler('GET /api/products', 5, 90, 1),
      responseCode: '503',
      firstAssertionMessage: 'Bad gateway',
    };
    expect(smokeFollowUpMessage(smokeRun({
      samplers: [failedRequest],
      transactions: [transaction('Checkout', 4, 2)],
    }))).toBe(
      'Why did the smoke run of "Checkout" fail? Failed requests: GET /api/products (503: Bad gateway). Failed transactions: Checkout (2 of 4 failed). Look at these and suggest fixes.',
    );
  });
});

describe('smoke sampler ordering', () => {
  it('sorts failed samplers first, then by latency descending', () => {
    const samplers = [
      resultSampler('Fast passed', 10, 20),
      resultSampler('Slow failed', 10, 200, 1),
      resultSampler('Slow passed', 10, 300),
      resultSampler('Fast failed', 10, 50, 1),
    ];
    expect(sortSmokeSamplers(samplers).map(({ label }) => label)).toEqual([
      'Slow failed',
      'Fast failed',
      'Slow passed',
      'Fast passed',
    ]);
  });
});
