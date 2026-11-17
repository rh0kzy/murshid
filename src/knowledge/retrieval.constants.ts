/**
 * Retrieval confidence thresholds. Configured per tenant via
 * tenants.retrieval_config JSON ({ high, low, gapMin }); these are the
 * defaults for tenants without an override. NO inline magic numbers anywhere
 * else — confidence logic reads from these constants only.
 *
 * Semantics:
 * - high: top similarity ≥ high → the answer is almost certainly covered.
 * - medium: top ≥ low AND the gap between #1 and #2 ≥ gapMin → a clear
 *   single winner but not overwhelming.
 * - low: everything else (weak similarity, or a tie between two candidates).
 *
 * The values below are the design defaults; the evaluation script
 * (scripts/evaluate-retrieval.ts) measures the real score distribution and
 * may recommend adjusting them — one place to change.
 */
export const DEFAULT_RETRIEVAL_THRESHOLDS = {
  /** Minimum similarity to call a match "high confidence". */
  high: 0.72,
  /** Minimum similarity for a "medium confidence" single winner. */
  low: 0.52,
  /** Minimum lead of #1 over #2 for "medium confidence". */
  gapMin: 0.04,
} as const;

export interface RetrievalThresholds {
  high: number;
  low: number;
  gapMin: number;
}

/** Merge a tenant's optional retrieval_config over the defaults (validated). */
export function resolveThresholds(config: unknown): RetrievalThresholds {
  const defaults = DEFAULT_RETRIEVAL_THRESHOLDS;
  if (config === null || typeof config !== 'object') return { ...defaults };
  const raw = config as Record<string, unknown>;
  const num = (key: string, fallback: number): number => {
    const value = raw[key];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
      ? value
      : fallback;
  };
  return {
    high: num('high', defaults.high),
    low: num('low', defaults.low),
    gapMin: num('gapMin', defaults.gapMin),
  };
}
