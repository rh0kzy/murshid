import type { Env } from '../config/env.schema';

/**
 * Estimated USD cost of one completion. Prices are configuration, not
 * business logic: free-tier usage stays at zero unless the operator sets the
 * published per-million-token prices. The estimate is stored in usage_logs so
 * per-tenant metering has a consistent unit.
 */
export function estimateCostUsd(
  env: Pick<Env, 'LLM_INPUT_USD_PER_MTOK' | 'LLM_OUTPUT_USD_PER_MTOK'>,
  tokensIn: number,
  tokensOut: number,
): number {
  const cost =
    (Math.max(tokensIn, 0) / 1_000_000) * env.LLM_INPUT_USD_PER_MTOK +
    (Math.max(tokensOut, 0) / 1_000_000) * env.LLM_OUTPUT_USD_PER_MTOK;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
