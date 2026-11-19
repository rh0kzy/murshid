import { TransientHttpError, backoffDelay } from '../common/retry';

export interface HttpAttempt {
  attempt: number;
  maxAttempts: number;
  /** 0 means the request never got an HTTP response (network/timeout). */
  status: number;
  durationMs: number;
  rawBody: string;
  requestBody: unknown;
  error?: string;
  retryAfterMs?: number;
}

export interface JsonPostOptions {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  maxAttempts: number;
  label: string;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Observation hook (diagnostics/metrics). Must never affect the request. */
  onAttempt?: (attempt: HttpAttempt) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function notify(options: JsonPostOptions, attempt: HttpAttempt): void {
  try {
    options.onAttempt?.(attempt);
  } catch {
    // Diagnostics must never break the call path.
  }
}

/**
 * Shared HTTP policy for all OpenAI-compatible / Ollama calls: hard timeout,
 * retry only transient failures (network, 429, 5xx) with capped exponential
 * backoff, and honour the provider's Retry-After header when present.
 */
export async function postJsonWithRetry<T>(options: JsonPostOptions): Promise<T> {
  let lastError: Error = new Error('request never attempted');
  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    try {
      return await postJsonOnce<T>(options, attempt);
    } catch (error) {
      lastError = error as Error;
      if (!(error instanceof TransientHttpError)) throw error;
      if (attempt === options.maxAttempts) break;
      await sleep(
        error.retryAfterMs ??
          backoffDelay(attempt, {
            baseDelayMs: options.baseDelayMs ?? 500,
            maxDelayMs: options.maxDelayMs ?? 8_000,
          }),
      );
    }
  }
  throw lastError;
}

async function postJsonOnce<T>(options: JsonPostOptions, attempt: number): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(options.url, {
      method: 'POST',
      headers: options.headers,
      body: JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    notify(options, {
      attempt,
      maxAttempts: options.maxAttempts,
      status: 0,
      durationMs: Date.now() - started,
      rawBody: '',
      requestBody: options.body,
      error: String((error as Error).message),
    });
    throw new TransientHttpError(0, `network error: ${String((error as Error).message)}`);
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  const retryAfterHeader = response.headers.get('retry-after');
  const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : Number.NaN;
  const retryAfterMs = Number.isFinite(retryAfterSeconds)
    ? Math.max(0, retryAfterSeconds * 1000)
    : undefined;
  notify(options, {
    attempt,
    maxAttempts: options.maxAttempts,
    status: response.status,
    durationMs: Date.now() - started,
    rawBody: raw,
    requestBody: options.body,
    retryAfterMs,
  });

  if (response.ok) {
    try {
      return (raw ? JSON.parse(raw) : {}) as T;
    } catch (error) {
      throw new Error(`${options.label} returned invalid JSON: ${String((error as Error).message)}`);
    }
  }
  if (response.status === 429) {
    throw new TransientHttpError(
      429,
      `${options.label} rate limited: ${raw.slice(0, 200)}`,
      retryAfterMs,
    );
  }
  if (response.status >= 500) {
    throw new TransientHttpError(response.status, `${options.label} server error: ${raw.slice(0, 200)}`);
  }
  throw new Error(`${options.label} error ${response.status}: ${raw.slice(0, 200)}`);
}
