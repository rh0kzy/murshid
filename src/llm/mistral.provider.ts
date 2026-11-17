import { Inject, Injectable } from '@nestjs/common';
import { NotImplementedError } from '../common/not-implemented.error';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmProvider,
} from './llm-provider.interface';

/**
 * Mistral implementation stub. Implementation notes for whoever wires it up
 * (TODO(llm)):
 * - Add the official `@mistralai/mistralai` SDK (free tier) as a dependency.
 * - complete(): client.chat.complete(...) — map usage tokens into the result;
 *   the caller (usage module) persists tokens in/out and cost estimate.
 * - embed(): mistral-embed returns 1024-dim vectors — this matches the
 *   `vector(1024)` column and HNSW index created by the pgvector migration.
 * - Every call site must record usage via UsageService (token accounting per tenant).
 */
@Injectable()
export class MistralProvider implements LlmProvider {
  readonly name = 'mistral';

  constructor(@Inject(ENV) private readonly env: Env) {}

  async complete(_request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    // TODO(llm): implement with @mistralai/mistralai using this.env.MISTRAL_API_KEY
    // and this.env.MISTRAL_MODEL.
    void this.env;
    throw new NotImplementedError('MistralProvider.complete');
  }

  async embed(_text: string, _model?: string): Promise<number[]> {
    // TODO(llm): implement with mistral-embed (1024 dimensions).
    throw new NotImplementedError('MistralProvider.embed');
  }
}
