import { EmbeddingDimensionError } from './embedding-dimension';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider';

/** Fresh Response per call, with one vector per input text and a fixed width. */
function stubFetch(dimensions: number): jest.SpyInstance {
  return jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { input: string[] };
    const count = Array.isArray(body.input) ? body.input.length : 1;
    return new Response(
      JSON.stringify({
        embeddings: Array.from({ length: count }, () => new Array(dimensions).fill(0.1)),
        prompt_eval_count: 7,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });
}

describe('OllamaEmbeddingProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('embeds with the configured model and reports tokens', async () => {
    const fetchMock = stubFetch(1024);
    const provider = new OllamaEmbeddingProvider({
      baseUrl: 'http://localhost:11434',
      model: 'mxbai-embed-large',
      expectedDimensions: 1024,
    });
    const result = await provider.embedBatch({ texts: ['a', 'b'] });
    expect(result.embeddings).toHaveLength(2);
    expect(result.model).toBe('mxbai-embed-large');
    expect(result.tokensIn).toBe(7);
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(String(url)).toContain('/api/embed');
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'mxbai-embed-large',
      input: ['a', 'b'],
    });
  });

  it('fails with a clear dimension error for a wrong-size fake model', async () => {
    stubFetch(768);
    const provider = new OllamaEmbeddingProvider({
      baseUrl: 'http://localhost:11434',
      model: 'fake-768',
      expectedDimensions: 1024,
    });
    await expect(provider.embed('hello')).rejects.toBeInstanceOf(EmbeddingDimensionError);
    await expect(provider.embed('hello')).rejects.toThrow(/fake-768/);
    await expect(provider.embed('hello')).rejects.toThrow(/768.*1024/);
  });

  it('does not probe at startup when the provider is not selected', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    const provider = new OllamaEmbeddingProvider({
      baseUrl: 'http://localhost:11434',
      model: 'mxbai-embed-large',
      expectedDimensions: 1024,
      enabled: false,
    });
    await provider.onModuleInit();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('probes at startup when selected and accepts a matching model', async () => {
    stubFetch(1024);
    const provider = new OllamaEmbeddingProvider({
      baseUrl: 'http://localhost:11434',
      model: 'mxbai-embed-large',
      expectedDimensions: 1024,
      enabled: true,
    });
    await expect(provider.onModuleInit()).resolves.toBeUndefined();
  });
});
