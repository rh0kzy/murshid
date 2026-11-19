import { TransientHttpError, backoffDelay } from '../common/retry';

export interface JsonPostOptions {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  maxAttempts: number;
  label: string;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Shared HTTP policy for all OpenAI-compatible / Ollama calls: hard timeout,
 * retry only transient failures (network, 429, 5xx) with capped exponential
 * backoff, and honour the provider's Retry-After header when present.
 */
export async function postJsonWithRetry<T>(options: JsonPostOptions): Promise<T> {
  let lastError: Error = new Error('request never attempted');
  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    try {
      return await postJsonOnce<T>(options);
    } catch (error) {
      lastError = error as Error;
      if (!(error instanceof TransientHttpError)) throw error;
      if (attempt === options.maxAttempts) break;
      await sleep(error.retryAfterMs ?? backoffDelay(attempt, { baseDelayMs: 500, maxDelayMs: 8_000 }));
    }
  }
  throw lastError;
}

async function postJsonOnce<T>(options: JsonPostOptions): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  let response: Response;
  try {
    response = await fetch(options.url, {
      method: 'POST',
      headers: options.headers,
      body: JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    throw new TransientHttpError(0, `network error: ${String((error as Error).message)}`);
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  if (response.ok) {
    try {
      return (raw ? JSON.parse(raw) : {}) as T;
    } catch (error) {
      throw new Error(`${options.label} returned invalid JSON: ${String((error as Error).message)}`);
    }
  }
  if (response.status === 429) {
    const header = response.headers.get('retry-after');
    const seconds = header ? Number(header) : Number.NaN;
    throw new TransientHttpError(
      429,
      `${options.label} rate limited: ${raw.slice(0, 200)}`,
      Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : undefined,
    );
  }
  if (response.status >= 500) {
    throw new TransientHttpError(response.status, `${options.label} server error: ${raw.slice(0, 200)}`);
  }
  throw new Error(`${options.label} error ${response.status}: ${raw.slice(0, 200)}`);
}
