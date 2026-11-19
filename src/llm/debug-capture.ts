import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { logger } from '../common/logger';
import { maskPhoneNumbersInText } from '../common/pii';
import type { Env } from '../config/env.schema';

/**
 * Opt-in, demo-only capture of raw LLM exchanges. It exists to diagnose real
 * provider failures (truncation, fences, safety blocks, 429s, schema drift)
 * without guessing. It is disabled by default and refuses non-demo tenants
 * even when the flag is on.
 */
export interface DebugCaptureSettings {
  enabled: boolean;
  dir: string;
  runId: string;
  maxChars: number;
}

export interface DebugCaptureContext {
  settings: DebugCaptureSettings;
  tenantId: string;
  tenantSlug: string;
  isDemo: boolean;
  step: string;
  model: string;
  scenarioId?: string;
}

export interface HttpAttemptRecord {
  attempt: number;
  maxAttempts: number;
  status: number;
  durationMs: number;
  rawBody: string;
  requestBody: unknown;
  error?: string;
  retryAfterMs?: number;
}

export interface CapturedResponseSummary {
  bytes: number;
  chars: number;
  finishReason: string | null;
  contentChars: number | null;
  contentPreview: string | null;
  providerModel: string | null;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
  } | null;
  error: string | null;
  parseError: boolean;
}

let fallbackRunId: string | undefined;

export function debugCaptureSettingsFromEnv(
  env: Pick<Env, 'LLM_DEBUG_CAPTURE' | 'LLM_DEBUG_CAPTURE_DIR' | 'LLM_DEBUG_CAPTURE_MAX_CHARS' | 'LLM_DEBUG_RUN_ID'>,
): DebugCaptureSettings {
  // One run id per process: computing it per call would create a file per call.
  fallbackRunId ??= `capture-${process.pid}-${Date.now()}`;
  return {
    enabled: env.LLM_DEBUG_CAPTURE,
    dir: env.LLM_DEBUG_CAPTURE_DIR,
    runId: env.LLM_DEBUG_RUN_ID || fallbackRunId,
    maxChars: env.LLM_DEBUG_CAPTURE_MAX_CHARS,
  };
}

/** Extract the facts needed to tell failure modes apart, from a raw HTTP body. */
export function summarizeResponse(rawBody: string): CapturedResponseSummary {
  const bytes = Buffer.byteLength(rawBody);
  const chars = rawBody.length;
  if (!rawBody) {
    return {
      bytes,
      chars,
      finishReason: null,
      contentChars: null,
      contentPreview: null,
      providerModel: null,
      usage: null,
      error: null,
      parseError: true,
    };
  }
  try {
    const parsed = JSON.parse(rawBody) as {
      choices?: Array<{
        finish_reason?: unknown;
        message?: { content?: unknown };
      }>;
      usage?: Record<string, unknown>;
      model?: unknown;
      error?: { message?: unknown };
    };
    const choice = parsed.choices?.[0];
    const content = typeof choice?.message?.content === 'string' ? choice.message.content : null;
    const usage = parsed.usage ?? null;
    const numberOrNull = (value: unknown): number | null =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    return {
      bytes,
      chars,
      finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
      contentChars: content === null ? null : content.length,
      contentPreview: content === null ? null : maskPhoneNumbersInText(content).slice(0, 500),
      providerModel: typeof parsed.model === 'string' ? parsed.model : null,
      usage: usage
        ? {
            promptTokens: numberOrNull(usage['prompt_tokens']),
            completionTokens: numberOrNull(usage['completion_tokens']),
            totalTokens: numberOrNull(usage['total_tokens']),
          }
        : null,
      error: typeof parsed.error?.message === 'string' ? parsed.error.message : null,
      parseError: false,
    };
  } catch {
    return {
      bytes,
      chars,
      finishReason: null,
      contentChars: null,
      contentPreview: null,
      providerModel: null,
      usage: null,
      error: null,
      parseError: true,
    };
  }
}

interface SummarizedRequest {
  model: string | null;
  temperature: number | null;
  maxTokens: number | null;
  responseFormat: string | null;
  messageCount: number;
  promptChars: number;
  prompt: string;
}

function summarizeRequest(requestBody: unknown, maxChars: number): SummarizedRequest {
  const body =
    requestBody !== null && typeof requestBody === 'object'
      ? (requestBody as Record<string, unknown>)
      : {};
  const messages = Array.isArray(body['messages']) ? body['messages'] : [];
  const prompt = messages
    .map((message) => {
      if (message === null || typeof message !== 'object') return '';
      const entry = message as Record<string, unknown>;
      return `[${String(entry['role'])}]\n${String(entry['content'] ?? '')}`;
    })
    .join('\n\n');
  const responseFormat =
    body['response_format'] !== null && typeof body['response_format'] === 'object'
      ? JSON.stringify(body['response_format'])
      : null;
  return {
    model: typeof body['model'] === 'string' ? body['model'] : null,
    temperature: typeof body['temperature'] === 'number' ? body['temperature'] : null,
    maxTokens: typeof body['max_tokens'] === 'number' ? body['max_tokens'] : null,
    responseFormat,
    messageCount: messages.length,
    promptChars: prompt.length,
    prompt: maskPhoneNumbersInText(prompt).slice(0, maxChars),
  };
}

/**
 * Append one sanitized JSONL record per HTTP attempt. Never throws: debugging
 * must never break a reply. A non-demo or disabled context is a no-op.
 */
export function recordHttpAttempt(
  context: DebugCaptureContext | undefined,
  attempt: HttpAttemptRecord,
): void {
  if (!context || !context.settings.enabled || !context.isDemo) return;
  try {
    const record = {
      schema: 1,
      ts: new Date().toISOString(),
      runId: context.settings.runId,
      scenarioId: context.scenarioId ?? null,
      tenantId: context.tenantId,
      tenantSlug: context.tenantSlug,
      isDemo: context.isDemo,
      provider: 'openai-compatible',
      step: context.step,
      model: context.model,
      attempt: attempt.attempt,
      maxAttempts: attempt.maxAttempts,
      status: attempt.status,
      durationMs: attempt.durationMs,
      retryAfterMs: attempt.retryAfterMs ?? null,
      error: attempt.error ?? null,
      response: summarizeResponse(attempt.rawBody),
      rawText: maskPhoneNumbersInText(attempt.rawBody).slice(0, context.settings.maxChars),
      request: summarizeRequest(attempt.requestBody, context.settings.maxChars),
    };
    mkdirSync(context.settings.dir, { recursive: true });
    const safeRunId = context.settings.runId.replace(/[^a-zA-Z0-9._-]/g, '_');
    appendFileSync(
      join(context.settings.dir, `${safeRunId}.jsonl`),
      `${JSON.stringify(record)}\n`,
      'utf8',
    );
  } catch (error) {
    logger.warn({
      msg: 'LLM debug capture failed (reply continues)',
      reason: String((error as Error).message).slice(0, 160),
    });
  }
}
