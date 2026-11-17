/** Transient HTTP errors that are safe to retry with backoff. */
export class TransientHttpError extends Error {
  constructor(
    readonly httpStatus: number,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'TransientHttpError';
  }
}

/** Retry `fn` while it throws TransientHttpError: capped exponential backoff. */
export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: { maxAttempts: number; baseDelayMs: number; maxDelayMs: number } = {
    maxAttempts: 4,
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  },
): Promise<T> {
  let lastError: Error = new Error('never attempted');
  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error as Error;
      if (!(error instanceof TransientHttpError)) throw error;
      if (attempt === options.maxAttempts) break;
      const delay = error.retryAfterMs ?? backoffDelay(attempt, options);
      await sleep(delay);
    }
  }
  throw lastError;
}

/** Pure, unit-testable: baseDelay * 2^(attempt-1), capped. */
export function backoffDelay(attempt: number, options: { baseDelayMs: number; maxDelayMs: number }): number {
  return Math.min(options.baseDelayMs * 2 ** (attempt - 1), options.maxDelayMs);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
