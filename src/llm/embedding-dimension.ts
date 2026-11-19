/**
 * Embedding vectors are stored in a fixed vector(1024) pgvector column. A
 * model with a different output dimension would either fail the INSERT or —
 * worse — silently compare incomparable vectors. Every embedding provider is
 * checked against the configured column size at startup and on first use.
 */
export class EmbeddingDimensionError extends Error {
  constructor(model: string, actual: number, expected: number) {
    super(
      `Embedding model "${model}" returned ${actual} dimensions but the database ` +
        `vector column is ${expected}. Pull a ${expected}-dimensional model (e.g. ` +
        'mxbai-embed-large or bge-m3 for 1024) or set EMBEDDING_DIMENSIONS to match ' +
        'the column, then re-embed. Refusing to store mixed-dimension vectors.',
    );
    this.name = 'EmbeddingDimensionError';
  }
}

/** Pure check: throws a clear error when a vector does not match the column. */
export function assertEmbeddingDimension(
  embedding: number[],
  expected: number,
  model: string,
): void {
  if (!Array.isArray(embedding) || embedding.length !== expected) {
    throw new EmbeddingDimensionError(model, embedding?.length ?? 0, expected);
  }
}

/**
 * First-use probe: embed a short sentinel text and assert its dimension.
 * Provider/network errors propagate unchanged (they are not dimension errors).
 */
export async function probeEmbeddingDimension(
  embed: () => Promise<number[]>,
  expected: number,
  model: string,
): Promise<number> {
  const vector = await embed();
  assertEmbeddingDimension(vector, expected, model);
  return vector.length;
}
