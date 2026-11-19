import { Injectable, type OnModuleInit } from '@nestjs/common';
import { logger } from '../common/logger';
import { postJsonWithRetry } from './http';
import {
  assertEmbeddingDimension,
  probeEmbeddingDimension,
} from './embedding-dimension';
import type {
  EmbeddingProvider,
  LlmEmbeddingRequest,
  LlmEmbeddingResult,
} from './llm-provider.interface';

export interface OllamaEmbeddingConfig {
  baseUrl: string;
  model: string;
  expectedDimensions: number;
  /** Only probe at startup when this provider is actually selected. */
  enabled?: boolean;
}

interface EmbedResponse {
  embeddings?: number[][];
  model?: string;
  prompt_eval_count?: number;
  usage?: { prompt_tokens?: number };
}

const EMBED_TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 4;
const BATCH_SIZE = 32;
const DIMENSION_PROBE = 'dimension check';

/**
 * Local Ollama embeddings via POST /api/embed. The model is configuration
 * (OLLAMA_EMBEDDING_MODEL), never hardcoded: any model whose output matches
 * EMBEDDING_DIMENSIONS (the pgvector column size) is accepted. The dimension
 * is verified once at startup and again on first use; a mismatch fails loudly.
 */
@Injectable()
export class OllamaEmbeddingProvider implements EmbeddingProvider, OnModuleInit {
  readonly name = 'ollama';
  private dimensionChecked = false;

  constructor(private readonly config: OllamaEmbeddingConfig) {}

  async onModuleInit(): Promise<void> {
    if (this.config.enabled === false) return;
    try {
      await this.ensureDimension();
      logger.info({
        msg: 'Ollama embedding dimension verified',
        model: this.config.model,
        dimensions: this.config.expectedDimensions,
      });
    } catch (error) {
      // Startup validation must fail loudly: a wrong model would corrupt the
      // vector column (or silently compare incomparable vectors).
      throw error;
    }
  }

  private async ensureDimension(): Promise<void> {
    if (this.dimensionChecked) return;
    await probeEmbeddingDimension(
      async () => (await this.embedOnce([DIMENSION_PROBE])).embeddings[0]!,
      this.config.expectedDimensions,
      this.config.model,
    );
    this.dimensionChecked = true;
  }

  async embed(text: string, model?: string): Promise<number[]> {
    const result = await this.embedBatch({ texts: [text], model });
    return result.embeddings[0]!;
  }

  async embedBatch(request: LlmEmbeddingRequest): Promise<LlmEmbeddingResult> {
    await this.ensureDimension();
    const model = request.model ?? this.config.model;
    const embeddings: number[][] = [];
    let tokensIn = 0;
    for (let offset = 0; offset < request.texts.length; offset += BATCH_SIZE) {
      const batch = request.texts.slice(offset, offset + BATCH_SIZE);
      const result = await this.embedOnce(batch, model);
      embeddings.push(...result.embeddings);
      tokensIn += result.tokensIn;
      for (const vector of result.embeddings) {
        assertEmbeddingDimension(vector, this.config.expectedDimensions, model);
      }
    }
    return { embeddings, tokensIn, model };
  }

  private async embedOnce(
    texts: string[],
    model = this.config.model,
  ): Promise<{ embeddings: number[][]; tokensIn: number }> {
    const parsed = await postJsonWithRetry<EmbedResponse>({
      url: `${this.config.baseUrl.replace(/\/$/, '')}/api/embed`,
      headers: { 'content-type': 'application/json' },
      body: { model, input: texts },
      timeoutMs: EMBED_TIMEOUT_MS,
      maxAttempts: MAX_ATTEMPTS,
      label: 'Ollama embed',
    });
    const embeddings = (parsed.embeddings ?? []).filter((e): e is number[] => Array.isArray(e));
    if (embeddings.length !== texts.length) {
      throw new Error(`Ollama embeddings: expected ${texts.length}, got ${embeddings.length}`);
    }
    const estimated = texts.reduce(
      (sum, text) => sum + text.split(/\s+/).filter(Boolean).length,
      0,
    );
    return {
      embeddings,
      tokensIn: parsed.prompt_eval_count ?? parsed.usage?.prompt_tokens ?? estimated,
    };
  }
}
