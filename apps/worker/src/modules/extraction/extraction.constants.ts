export const EXTRACTOR = Symbol('EXTRACTOR');
export const EXTRACTION_QUEUE = Symbol('EXTRACTION_QUEUE');
export const WORKER_CONFIG = Symbol('WORKER_CONFIG');

export const LEASE = {
  durationMs: 45_000,
  heartbeatMs: 15_000,
} as const;

export const RETRY = {
  maxAttempts: 3,
  baseBackoffMs: 10_000,
} as const;

export const RECONCILER = {
  intervalMs: 15_000,
  batchSize: 100,
} as const;
