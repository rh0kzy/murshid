import { logger } from '../common/logger';
import { TransientHttpError } from '../common/retry';
import type {
  ChatProvider,
  LlmCompletionRequest,
  LlmCompletionResult,
} from './llm-provider.interface';

/**
 * Chat provider with a configured secondary provider.
 *
 * The primary keeps its model and capabilities. When it fails with a transient
 * error (network, timeout, 429, 5xx) *after its own retries*, the same request
 * is replayed on the fallback provider using the fallback's model. Native JSON
 * schemas are only forwarded when the fallback declares support, so a provider
 * without `json_schema` never receives an unsupported field.
 *
 * Non-transient failures (bad API key, malformed request) are rethrown: a
 * fallback must never mask a configuration error.
 */
export class FailoverChatProvider implements ChatProvider {
  readonly name: string;

  constructor(
    private readonly primary: ChatProvider,
    private readonly fallback: ChatProvider,
    private readonly fallbackModel: string,
    private readonly fallbackSupportsJsonSchema: boolean,
  ) {
    this.name = `${primary.name}->${fallback.name}`;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    try {
      return await this.primary.complete(request);
    } catch (error) {
      if (!(error instanceof TransientHttpError)) throw error;
      logger.warn({
        msg: 'primary chat provider failed; trying fallback',
        primary: this.primary.name,
        fallback: this.fallback.name,
        reason: String((error as Error).message).slice(0, 160),
      });
      return this.fallback.complete(this.forFallback(request));
    }
  }

  private forFallback(request: LlmCompletionRequest): LlmCompletionRequest {
    const { jsonSchema, ...rest } = request;
    return {
      ...rest,
      model: this.fallbackModel,
      ...(this.fallbackSupportsJsonSchema && jsonSchema ? { jsonSchema } : {}),
    };
  }
}
