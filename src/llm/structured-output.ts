import { logger } from '../common/logger';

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
}

export interface StructuredCompleteOptions<T> {
  reliableJsonMode: boolean;
  call: (options: StructuredCallOptions) => Promise<StructuredCallResult>;
  parse: (raw: string) => T | null;
  log?: (warning: { msg: string; [key: string]: unknown }) => void;
}

export interface StructuredOutcome<T> {
  value: T | null;
  attempts: number;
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
  for (const retry of [false, true]) {
    attempts++;
    try {
      const result = await options.call({
        strict: retry || !options.reliableJsonMode,
        retry,
        responseFormat: options.reliableJsonMode ? 'json' : undefined,
      });
      const value = options.parse(result.text ?? '');
      if (value !== null) return { value, attempts };
      warn({
        msg: retry
          ? 'structured output invalid after retry; using safe fallback'
          : 'structured output invalid; retrying with a strict prompt',
        attempt: attempts,
        model: result.model,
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
  return { value: null, attempts };
}
