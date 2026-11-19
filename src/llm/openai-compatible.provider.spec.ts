import { MissingApiKeyError } from './llm-provider.interface';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

const provider = (overrides: Partial<{ apiKey: string; model: string }> = {}) =>
  new OpenAiCompatibleProvider({
    name: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    ...overrides,
  });

describe('OpenAiCompatibleProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends the configured model, messages and bearer token, and parses usage', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 12, completion_tokens: 5 },
        model: 'gemini-3.1-flash-lite',
      }),
    );
    const result = await provider().complete({
      messages: [{ role: 'user', content: 'hello' }],
      responseFormat: 'json',
      temperature: 0,
    });
    expect(result).toEqual({
      text: '{"ok":true}',
      tokensIn: 12,
      tokensOut: 5,
      model: 'gemini-3.1-flash-lite',
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('/v1beta/openai/chat/completions');
    expect((init as RequestInit).headers).toMatchObject({ authorization: 'Bearer test-key' });
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({
      model: 'gemini-3.1-flash-lite',
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: 'hello' }],
    });
  });

  it('sends a native JSON schema when the provider supports it', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(jsonResponse({ choices: [{ message: { content: '{"ok":true}' } }], usage: {} }));
    const schema = {
      type: 'object',
      properties: { language: { type: 'string' } },
      required: ['language'],
      additionalProperties: false,
    };
    await provider().complete({
      messages: [],
      jsonSchema: { name: 'understanding', schema },
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'understanding', strict: true, schema },
      },
    });
  });

  it('honours a per-request model override (per-tenant config)', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'ok' } }], usage: {} }),
    );
    await provider().complete({ messages: [], model: 'other-model' });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      model: 'other-model',
    });
  });

  it('throws MissingApiKeyError when no key is configured', async () => {
    await expect(provider({ apiKey: undefined }).complete({ messages: [] })).rejects.toBeInstanceOf(
      MissingApiKeyError,
    );
  });

  it('retries on 429 and respects Retry-After', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ error: 'slow down' }, 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(
        jsonResponse({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1 } }),
      );
    const result = await provider().complete({ messages: [] });
    expect(result.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('counts 429 rate limits for measurement without changing retry behaviour', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ error: 'slow down' }, 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(
        jsonResponse({ choices: [{ message: { content: 'ok' } }], usage: {} }),
      );
    const instance = provider();
    await instance.complete({ messages: [] });
    expect(instance.statsSnapshot()).toMatchObject({
      calls: 1,
      attempts: 2,
      rateLimited429: 1,
      statusCounts: { '429': 1, '200': 1 },
    });
  });

  it('sends configurable output budget and reasoning effort', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' } }], usage: {} }));
    await provider().complete({
      messages: [],
      maxTokens: 1_200,
      reasoningEffort: 'low',
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      max_tokens: 1_200,
      reasoning_effort: 'low',
    });
  });

  it('does not retry a terminal 400 error', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(jsonResponse({ error: 'bad model' }, 400));
    await expect(provider().complete({ messages: [] })).rejects.toThrow(/error 400/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports an empty completion as an error', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ choices: [], usage: {} }));
    await expect(provider().complete({ messages: [] })).rejects.toThrow(/empty message/);
  });
});
