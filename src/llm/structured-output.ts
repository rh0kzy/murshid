import { logger } from '../common/logger';
import type { LlmJsonSchema } from './llm-provider.interface';

/** Minimal shape a chat call must return for structured output to be metered. */
export interface StructuredCallResult {
  text: string;
  tokensIn?: number;
  tokensOut?: number;
  model?: string;
}

export interface StructuredCallOptions {
  /** True when the provider has a reliable JSON mode (request it, no strict prompt). */
  strict: boolean;
  /** True on the second (retry) attempt. */
  retry: boolean;
  /** Only set for providers with reliable JSON mode. */
  responseFormat: 'json' | undefined;
  /** Only set for providers with native JSON-schema support. */
  jsonSchema?: LlmJsonSchema;
}

export interface StructuredCompleteOptions<T> {
  reliableJsonMode: boolean;
  /** Native schema to send when the provider supports it (implies JSON mode). */
  jsonSchema?: LlmJsonSchema;
  call: (options: StructuredCallOptions) => Promise<StructuredCallResult>;
  parse: (raw: string) => T | null;
  /**
   * Cheap deterministic repair tried once before the retry (e.g. closing JSON
   * truncated by an output token limit). The repaired text is still validated.
   */
  repair?: (raw: string) => string | null;
  log?: (warning: { msg: string; [key: string]: unknown }) => void;
}

export interface StructuredOutcome<T> {
  value: T | null;
  attempts: number;
  /** True when every attempt failed because the provider threw (503/timeout/etc.). */
  providerFailed: boolean;
}

/**
 * Robust structured output for providers with unreliable JSON mode:
 * strict prompt → extract/validate → retry once with a stricter prompt →
 * null (caller applies its existing safe fallback). Never throws: a malformed
 * model response or a provider error must never crash the pipeline.
 */
export async function structuredComplete<T>(
  options: StructuredCompleteOptions<T>,
): Promise<StructuredOutcome<T>> {
  const warn = options.log ?? ((entry) => logger.warn(entry));
  let attempts = 0;
  let threwOnAll = true;
  let anyReturned = false;
  for (const retry of [false, true]) {
    attempts++;
    try {
      // A native schema also implies JSON framing: the API enforces it, so the
      // strict text instruction is unnecessary on the first attempt.
      const usesSchema = options.jsonSchema !== undefined;
      const usesJson = options.reliableJsonMode || usesSchema;
      const result = await options.call({
        strict: retry || !usesJson,
        retry,
        responseFormat: usesJson ? 'json' : undefined,
        jsonSchema: usesSchema ? options.jsonSchema : undefined,
      });
      anyReturned = true;
      threwOnAll = false;
      const raw = result.text ?? '';
      const value = options.parse(raw);
      if (value !== null) return { value, attempts, providerFailed: false };
      const repaired = options.repair?.(raw);
      if (repaired && repaired !== raw) {
        const repairedValue = options.parse(repaired);
        if (repairedValue !== null) {
          warn({
            msg: 'structured output recovered by closing truncated JSON',
            attempt: attempts,
            model: result.model,
            chars: raw.length,
          });
          return { value: repairedValue, attempts, providerFailed: false };
        }
      }
      warn({
        msg: retry
          ? 'structured output invalid after retry; using safe fallback'
          : 'structured output invalid; retrying with a strict prompt',
        attempt: attempts,
        model: result.model,
        chars: raw.length,
      });
    } catch (error) {
      warn({
        msg: retry
          ? 'structured output call failed after retry; using safe fallback'
          : 'structured output call failed; retrying',
        attempt: attempts,
        reason: String((error as Error).message).slice(0, 160),
      });
    }
  }
  return { value: null, attempts, providerFailed: threwOnAll && !anyReturned };
}
