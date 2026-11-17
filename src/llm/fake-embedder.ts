import { Injectable } from '@nestjs/common';
import { normalizeArabic } from '../common/text/normalize';
import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmEmbeddingRequest,
  LlmEmbeddingResult,
  LlmProvider,
} from './llm-provider.interface';

/**
 * Deterministic fake embedder for UNIT TESTS and offline demos only — it
 * produces stable 1024-dim vectors by hashing normalized tokens into buckets
 * (bag of words, L2-normalized). Cosine similarity behaves like token overlap:
 * shared meaningful tokens score high, disjoint texts score ~0. It is NOT a
 * semantic model: never use it to claim retrieval quality (that is what the
 * evaluation script with a real MISTRAL_API_KEY is for).
 */

const DIMENSIONS = 1024;

@Injectable()
export class FakeEmbedder implements LlmProvider {
  readonly name = 'fake';

  async complete(_request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    throw new Error('FakeEmbedder.complete is not available');
  }

  async embedBatch(request: LlmEmbeddingRequest): Promise<LlmEmbeddingResult> {
    if (request.model && request.model !== 'fake') {
      throw new Error(`FakeEmbedder only supports the "fake" model, got ${request.model}`);
    }
    return {
      embeddings: request.texts.map((text) => hashTokens(text)),
      tokensIn: request.texts.reduce((sum, text) => sum + text.split(/\s+/).filter(Boolean).length, 0),
      model: 'fake',
    };
  }

  async embed(text: string): Promise<number[]> {
    const result = await this.embedBatch({ texts: [text] });
    return result.embeddings[0]!;
  }
}

/** Token-hash bag-of-words vector, L2 normalized. Exported for tests. */
export function hashTokens(text: string, dimensions = DIMENSIONS): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = normalizeArabic(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (const token of tokens) {
    const index = fnv1a(token) % dimensions;
    vector[index] = (vector[index] ?? 0) + 1;
  }
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vector.map((v) => v / norm);
}

function fnv1a(token: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}
