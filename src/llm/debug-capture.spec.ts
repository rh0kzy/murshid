import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  debugCaptureSettingsFromEnv,
  recordHttpAttempt,
  summarizeResponse,
  type DebugCaptureContext,
} from './debug-capture';

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'murshid-capture-'));
}

function context(dir: string, isDemo = true): DebugCaptureContext {
  return {
    settings: { enabled: true, dir, runId: 'run-1', maxChars: 10_000 },
    tenantId: 'tenant-1',
    tenantSlug: 'demo-tenant',
    isDemo,
    step: 'generation',
    model: 'gemini-3.1-flash-lite',
    scenarioId: 'ar-price',
  };
}

const body = JSON.stringify({
  model: 'gemini-3.1-flash-lite',
  choices: [
    {
      finish_reason: 'stop',
      message: { content: 'Call +971 50 123 4567 or {"response":"secret"}' },
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 7, total_tokens: 17 },
});

describe('summarizeResponse', () => {
  it('extracts finish reason, usage and content length', () => {
    expect(summarizeResponse(body)).toMatchObject({
      finishReason: 'stop',
      contentChars: 46,
      providerModel: 'gemini-3.1-flash-lite',
      usage: { promptTokens: 10, completionTokens: 7, totalTokens: 17 },
      parseError: false,
    });
  });

  it('marks a non-JSON body as a parse error instead of throwing', () => {
    expect(summarizeResponse('<html>gateway</html>')).toMatchObject({ parseError: true });
  });
});

describe('recordHttpAttempt', () => {
  it('writes a JSONL record with status, finish reason, usage, length and masked raw text', () => {
    const dir = tempDir();
    try {
      recordHttpAttempt(context(dir), {
        attempt: 1,
        maxAttempts: 4,
        status: 200,
        durationMs: 123,
        rawBody: body,
        requestBody: {
          model: 'gemini-3.1-flash-lite',
          max_tokens: 420,
          messages: [{ role: 'user', content: 'phone +971501234567' }],
        },
      });
      const files = readdirSync(dir);
      expect(files).toEqual(['run-1.jsonl']);
      const record = JSON.parse(readFileSync(join(dir, files[0]!), 'utf8').trim()) as Record<
        string,
        unknown
      >;
      expect(record).toMatchObject({
        scenarioId: 'ar-price',
        status: 200,
        step: 'generation',
        attempt: 1,
        response: { finishReason: 'stop', contentChars: 46 },
      });
      expect(JSON.stringify(record)).not.toContain('971501234567');
      expect(JSON.stringify(record)).not.toContain('971 50 123 4567');
      expect(JSON.stringify(record)).not.toContain('1234567');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('never captures a real tenant even when the flag is enabled', () => {
    const dir = tempDir();
    try {
      recordHttpAttempt(context(dir, false), {
        attempt: 1,
        maxAttempts: 1,
        status: 200,
        durationMs: 1,
        rawBody: body,
        requestBody: {},
      });
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is off by default', () => {
    const settings = debugCaptureSettingsFromEnv({
      LLM_DEBUG_CAPTURE: false,
      LLM_DEBUG_CAPTURE_DIR: 'x',
      LLM_DEBUG_CAPTURE_MAX_CHARS: 100,
      LLM_DEBUG_RUN_ID: 'r',
    });
    expect(settings.enabled).toBe(false);
  });

  it('reuses one run id per process when none is configured', () => {
    const first = debugCaptureSettingsFromEnv({
      LLM_DEBUG_CAPTURE: true,
      LLM_DEBUG_CAPTURE_DIR: 'x',
      LLM_DEBUG_CAPTURE_MAX_CHARS: 100,
    });
    const second = debugCaptureSettingsFromEnv({
      LLM_DEBUG_CAPTURE: true,
      LLM_DEBUG_CAPTURE_DIR: 'x',
      LLM_DEBUG_CAPTURE_MAX_CHARS: 100,
    });
    expect(first.runId).toBe(second.runId);
    expect(first.runId).toMatch(/^capture-/);
  });

  it('captures failed HTTP attempts (status and error) too', () => {
    const dir = tempDir();
    try {
      recordHttpAttempt(context(dir), {
        attempt: 1,
        maxAttempts: 1,
        status: 503,
        durationMs: 9,
        rawBody: JSON.stringify({ error: { message: 'high demand' } }),
        requestBody: {},
        error: 'server error',
      });
      const record = JSON.parse(readFileSync(join(dir, 'run-1.jsonl'), 'utf8').trim()) as Record<
        string,
        unknown
      >;
      expect(record).toMatchObject({ status: 503, error: 'server error' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
