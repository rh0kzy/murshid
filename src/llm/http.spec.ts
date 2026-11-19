import {
  RATE_LIMIT_429_BODY,
  UNAVAILABLE_503_BODY,
} from '../../test/fixtures/llm-failures';
import { postJsonWithRetry, type HttpAttempt } from './http';

function response(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/json', ...headers } });
}

const options = (onAttempt: (attempt: HttpAttempt) => void) => ({
  url: 'https://example.test/chat/completions',
  headers: { 'content-type': 'application/json' },
  body: { model: 'gemini-3.1-flash-lite', messages: [] },
  timeoutMs: 5_000,
  maxAttempts: 3,
  baseDelayMs: 0,
  maxDelayMs: 0,
  label: 'test chat',
  onAttempt,
});

describe('postJsonWithRetry', () => {
  afterEach(() => jest.restoreAllMocks());

  it('retries a 429 using the captured provider envelope', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(response(RATE_LIMIT_429_BODY, 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), 200));
    const statuses: number[] = [];
    const result = await postJsonWithRetry<{ choices: Array<{ message: { content: string } }> }>(
      options((attempt) => statuses.push(attempt.status)),
    );
    expect(result.choices[0]?.message.content).toBe('ok');
    expect(statuses).toEqual([429, 200]);
  });

  it('retries the 503 observed during the live runs', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(response(UNAVAILABLE_503_BODY, 503))
      .mockResolvedValueOnce(response(JSON.stringify({ ok: true }), 200));
    const statuses: number[] = [];
    await postJsonWithRetry(options((attempt) => statuses.push(attempt.status)));
    expect(statuses).toEqual([503, 200]);
  });

  it('stops after maxAttempts and surfaces the last 429', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () => response(RATE_LIMIT_429_BODY, 429, { 'retry-after': '0' }));
    const statuses: number[] = [];
    await expect(postJsonWithRetry(options((attempt) => statuses.push(attempt.status)))).rejects.toThrow(
      /rate limited/,
    );
    expect(statuses).toEqual([429, 429, 429]);
  });

  it('reports network failures with status 0', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('socket closed'));
    const attempts: HttpAttempt[] = [];
    await expect(postJsonWithRetry(options((attempt) => attempts.push(attempt)))).rejects.toThrow(
      /network error/,
    );
    expect(attempts).toHaveLength(3);
    expect(attempts.every((attempt) => attempt.status === 0)).toBe(true);
  });
});
