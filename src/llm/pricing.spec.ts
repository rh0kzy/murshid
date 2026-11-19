import { estimateCostUsd, parsePriceTable } from './pricing';
import type { Env } from '../config/env.schema';

const baseEnv = {
  LLM_PRICE_TABLE_JSON: '{}',
  LLM_INPUT_USD_PER_MTOK: 0,
  LLM_OUTPUT_USD_PER_MTOK: 0,
} as Env;

describe('per-model pricing table', () => {
  it('treats an empty table as free', () => {
    expect(estimateCostUsd(baseEnv, 'gemini-3.1-flash-lite', 1_000_000, 1_000_000)).toBe(0);
  });

  it('prices a known model from configuration', () => {
    const env = {
      ...baseEnv,
      LLM_PRICE_TABLE_JSON: JSON.stringify({
        'mistral-small-latest': { input: 0.1, output: 0.3 },
      }),
    } as Env;
    expect(estimateCostUsd(env, 'mistral-small-latest', 1_000_000, 1_000_000)).toBe(0.4);
    expect(estimateCostUsd(env, 'gemini-3.1-flash-lite', 1_000_000, 1_000_000)).toBe(0);
  });

  it('uses the configured scalar fallback for unlisted models', () => {
    const env = {
      ...baseEnv,
      LLM_INPUT_USD_PER_MTOK: 0.05,
    } as Env;
    expect(estimateCostUsd(env, 'unknown', 1_000_000, 0)).toBe(0.05);
  });

  it('rejects a malformed price table at load time', () => {
    expect(() => parsePriceTable('not json')).toThrow(/LLM_PRICE_TABLE_JSON/);
    expect(() => parsePriceTable('[1,2]')).toThrow(/LLM_PRICE_TABLE_JSON/);
  });

  it('ignores negative token counts', () => {
    const env = {
      ...baseEnv,
      LLM_PRICE_TABLE_JSON: JSON.stringify({ m: { input: 1, output: 1 } }),
    } as Env;
    expect(estimateCostUsd(env, 'm', -10, -10)).toBe(0);
  });
});
