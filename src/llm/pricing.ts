import type { Env } from '../config/env.schema';

/**
 * Per-model price table (configuration, not code). Free providers cost zero
 * by default; operators add published per-million-token prices for paid models.
 * This estimate feeds usage_logs and the budget guard but never changes behavior.
 */
export interface ModelPrice {
  input?: number;
  output?: number;
}
export type PriceTable = Record<string, ModelPrice>;

export function parsePriceTable(json: string): PriceTable {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new Error(`LLM_PRICE_TABLE_JSON is not valid JSON: ${String((error as Error).message)}`);
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('LLM_PRICE_TABLE_JSON must be a JSON object keyed by model name');
  }
  return parsed as PriceTable;
}

export function estimateCostUsd(
  env: Pick<
    Env,
    'LLM_PRICE_TABLE_JSON' | 'LLM_INPUT_USD_PER_MTOK' | 'LLM_OUTPUT_USD_PER_MTOK'
  >,
  model: string,
  tokensIn: number,
  tokensOut: number,
): number {
  const table = parsePriceTable(env.LLM_PRICE_TABLE_JSON ?? '{}');
  const entry = table[model];
  const input = typeof entry?.input === 'number' ? entry.input : env.LLM_INPUT_USD_PER_MTOK;
  const output = typeof entry?.output === 'number' ? entry.output : env.LLM_OUTPUT_USD_PER_MTOK;
  const cost = (Math.max(tokensIn, 0) / 1_000_000) * input + (Math.max(tokensOut, 0) / 1_000_000) * output;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
