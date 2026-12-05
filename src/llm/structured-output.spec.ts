import { structuredComplete, type StructuredCallResult } from './structured-output';

const ok: StructuredCallResult = { text: '{"intent":"greeting"}', tokensIn: 10, tokensOut: 4, model: 'm' };

describe('structuredComplete', () => {
  it('returns the parsed value on the first attempt', async () => {
    const call = jest.fn(async () => ok);
    const result = await structuredComplete({
      reliableJsonMode: true,
      call,
      parse: (raw: string) => (raw.includes('greeting') ? { intent: 'greeting' } : null),
    });
    expect(result.value).toEqual({ intent: 'greeting' });
    expect(result.attempts).toBe(1);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('retries once when the first output is malformed', async () => {
    const call = jest
      .fn()
      .mockResolvedValueOnce({ text: 'sorry, here: ```json not-json' })
      .mockResolvedValueOnce(ok);
    const result = await structuredComplete({
      reliableJsonMode: true,
      call,
      parse: (raw: string) => (raw.includes('greeting') ? { intent: 'greeting' } : null),
    });
    expect(result.value).toEqual({ intent: 'greeting' });
    expect(result.attempts).toBe(2);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('returns null after two malformed outputs instead of throwing', async () => {
    const call = jest.fn(async () => ({ text: 'not json at all' }));
    const result = await structuredComplete({
      reliableJsonMode: true,
      call,
      parse: () => null,
    });
    expect(result.value).toBeNull();
    expect(result.attempts).toBe(2);
  });

  it('swallows provider errors and still returns null', async () => {
    const call = jest.fn(async () => {
      throw new Error('provider exploded');
    });
    const result = await structuredComplete({
      reliableJsonMode: true,
      call,
      parse: () => null,
    });
    expect(result.value).toBeNull();
    expect(result.attempts).toBe(2);
  });

  it('requests JSON mode and no strict prompt for reliable providers', async () => {
    const call = jest.fn(async () => ok);
    await structuredComplete({ reliableJsonMode: true, call, parse: () => ({}) });
    expect(call).toHaveBeenCalledWith(
      expect.objectContaining({ strict: false, retry: false, responseFormat: 'json' }),
    );
  });

  it('uses a strict prompt and disables JSON mode for unreliable providers', async () => {
    const call = jest.fn(async () => ok);
    await structuredComplete({ reliableJsonMode: false, call, parse: () => ({}) });
    expect(call).toHaveBeenCalledWith(
      expect.objectContaining({ strict: true, retry: false, responseFormat: undefined }),
    );
  });

  it('marks the second attempt as a retry with a strict prompt', async () => {
    const call = jest.fn(async () => ({ text: 'garbage' }));
    await structuredComplete({ reliableJsonMode: true, call, parse: () => null });
    expect(call).toHaveBeenLastCalledWith(
      expect.objectContaining({ strict: true, retry: true }),
    );
  });

  it('tries a cheap repair before spending a retry', async () => {
    const call = jest.fn(async () => ({ text: '{"reply":"hello"' }));
    const result = await structuredComplete({
      reliableJsonMode: false,
      call,
      parse: (raw) => {
        try {
          return JSON.parse(raw) as { reply: string };
        } catch {
          return null;
        }
      },
      repair: (raw) => `${raw}}`,
    });
    expect(result).toEqual({ value: { reply: 'hello' }, attempts: 1, providerFailed: false });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('falls back to the retry when the repaired text still fails validation', async () => {
    const call = jest
      .fn()
      .mockResolvedValueOnce({ text: '{"reply":' })
      .mockResolvedValueOnce({ text: '{"reply":"ok"}' });
    const result = await structuredComplete({
      reliableJsonMode: false,
      call,
      parse: (raw) => {
        try {
          const parsed = JSON.parse(raw) as { reply?: string };
          return parsed.reply ? parsed : null;
        } catch {
          return null;
        }
      },
      repair: () => null,
    });
    expect(result.value).toEqual({ reply: 'ok' });
    expect(result.attempts).toBe(2);
  });

  it('treats a native JSON schema as JSON mode and sends it on the first attempt', async () => {
    const call = jest.fn(async () => ({ text: '{"language":"ar"}' }));
    const schema = {
      type: 'object',
      properties: { language: { type: 'string' } },
      required: ['language'],
    };
    const result = await structuredComplete({
      reliableJsonMode: false,
      jsonSchema: { name: 'understanding', schema },
      call,
      parse: () => ({ language: 'ar' }),
    });
    expect(result.attempts).toBe(1);
    expect(call).toHaveBeenCalledWith({
      strict: false,
      retry: false,
      responseFormat: 'json',
      jsonSchema: { name: 'understanding', schema },
    });
  });
});
