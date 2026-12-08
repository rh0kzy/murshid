import { TransientHttpError } from '../common/retry';
import { FailoverChatProvider } from './failover-chat.provider';
import type {
  ChatProvider,
  LlmCompletionRequest,
  LlmCompletionResult,
} from './llm-provider.interface';

class FakeChatProvider implements ChatProvider {
  readonly calls: LlmCompletionRequest[] = [];

  constructor(
    readonly name: string,
    private readonly behaviour: (request: LlmCompletionRequest) => Promise<LlmCompletionResult>,
  ) {}

  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    this.calls.push(request);
    return this.behaviour(request);
  }
}

const ok = (model: string) => async (): Promise<LlmCompletionResult> => ({
  text: '{"ok":true}',
  tokensIn: 1,
  tokensOut: 1,
  model,
});

const request: LlmCompletionRequest = {
  model: 'primary-model',
  messages: [{ role: 'user', content: 'hi' }],
  responseFormat: 'json',
  jsonSchema: { name: 'understanding', schema: { type: 'object' } },
};

describe('FailoverChatProvider', () => {
  it('returns the primary result and never calls the fallback', async () => {
    const primary = new FakeChatProvider('primary', ok('primary-model'));
    const fallback = new FakeChatProvider('fallback', ok('fallback-model'));
    const provider = new FailoverChatProvider(primary, fallback, 'fallback-model', false);

    const result = await provider.complete(request);

    expect(result.model).toBe('primary-model');
    expect(primary.calls).toHaveLength(1);
    expect(fallback.calls).toHaveLength(0);
    expect(provider.name).toBe('primary->fallback');
  });

  it('retries on the fallback after a transient error, with its own model', async () => {
    const primary = new FakeChatProvider('primary', async () => {
      throw new TransientHttpError(503, 'primary server error');
    });
    const fallback = new FakeChatProvider('fallback', ok('fallback-model'));
    const provider = new FailoverChatProvider(primary, fallback, 'fallback-model', false);

    const result = await provider.complete(request);

    expect(result.model).toBe('fallback-model');
    expect(fallback.calls).toHaveLength(1);
    expect(fallback.calls[0]?.model).toBe('fallback-model');
    expect(fallback.calls[0]?.responseFormat).toBe('json');
  });

  it('drops a native json schema when the fallback does not support one', async () => {
    const primary = new FakeChatProvider('primary', async () => {
      throw new TransientHttpError(429, 'rate limited');
    });
    const fallback = new FakeChatProvider('fallback', ok('fallback-model'));
    const provider = new FailoverChatProvider(primary, fallback, 'fallback-model', false);

    await provider.complete(request);

    expect(fallback.calls[0]?.jsonSchema).toBeUndefined();
  });

  it('forwards a native json schema when the fallback supports one', async () => {
    const primary = new FakeChatProvider('primary', async () => {
      throw new TransientHttpError(0, 'network error');
    });
    const fallback = new FakeChatProvider('fallback', ok('fallback-model'));
    const provider = new FailoverChatProvider(primary, fallback, 'fallback-model', true);

    await provider.complete(request);

    expect(fallback.calls[0]?.jsonSchema).toEqual(request.jsonSchema);
  });

  it('rethrows non-transient errors instead of masking them', async () => {
    const primary = new FakeChatProvider('primary', async () => {
      throw new Error('invalid api key');
    });
    const fallback = new FakeChatProvider('fallback', ok('fallback-model'));
    const provider = new FailoverChatProvider(primary, fallback, 'fallback-model', false);

    await expect(provider.complete(request)).rejects.toThrow('invalid api key');
    expect(fallback.calls).toHaveLength(0);
  });
});
