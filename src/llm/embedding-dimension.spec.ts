import {
  EmbeddingDimensionError,
  assertEmbeddingDimension,
  probeEmbeddingDimension,
} from './embedding-dimension';

const EXPECTED = 1024;

describe('embedding dimension check', () => {
  it('accepts a vector matching the database column size', () => {
    expect(() => assertEmbeddingDimension(new Array(EXPECTED).fill(0), EXPECTED, 'mxbai-embed-large')).not.toThrow();
  });

  it('throws a clear error when the vector is the wrong size', () => {
    try {
      assertEmbeddingDimension(new Array(768).fill(0), EXPECTED, 'nomic-embed-text');
      throw new Error('expected a dimension error');
    } catch (error) {
      expect(error).toBeInstanceOf(EmbeddingDimensionError);
      const message = (error as Error).message;
      expect(message).toMatch(/nomic-embed-text/);
      expect(message).toMatch(/768/);
      expect(message).toMatch(/1024/);
    }
  });

  it('rejects an empty vector', () => {
    expect(() => assertEmbeddingDimension([], EXPECTED, 'broken-model')).toThrow(
      EmbeddingDimensionError,
    );
  });

  it('probeEmbeddingDimension returns the observed dimension on success', async () => {
    const observed = await probeEmbeddingDimension(
      async () => new Array(EXPECTED).fill(0.1),
      EXPECTED,
      'good-model',
    );
    expect(observed).toBe(EXPECTED);
  });

  it('probeEmbeddingDimension rejects a wrong-size model on first use', async () => {
    await expect(
      probeEmbeddingDimension(async () => new Array(512).fill(0.1), EXPECTED, 'small-model'),
    ).rejects.toBeInstanceOf(EmbeddingDimensionError);
  });

  it('probeEmbeddingDimension propagates provider/network errors', async () => {
    await expect(
      probeEmbeddingDimension(
        async () => {
          throw new Error('Ollama unreachable');
        },
        EXPECTED,
        'any-model',
      ),
    ).rejects.toThrow(/Ollama unreachable/);
  });
});
