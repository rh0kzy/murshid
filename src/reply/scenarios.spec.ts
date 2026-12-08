import type { Env } from '../config/env.schema';
import type { KnowledgeService } from '../knowledge/knowledge.service';
import type { LlmFactory } from '../llm/llm.factory';
import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmEmbeddingRequest,
  LlmEmbeddingResult,
  LlmProvider,
} from '../llm/llm-provider.interface';
import type { UsageService } from '../usage/usage.service';
import type { AreaResolverService } from './area-resolver.service';
import { ReplyEngineService } from './reply-engine.service';
import { resolveReplyConfig } from './reply.config';
import { REPLY_SCENARIOS, type ReplyScenario } from './scenarios';

const env = {
  MISTRAL_MODEL: 'test-model',
  LLM_INPUT_USD_PER_MTOK: 0.1,
  LLM_OUTPUT_USD_PER_MTOK: 0.3,
} as Env;

class ScenarioProvider implements LlmProvider {
  readonly name = 'scenario';
  calls = 0;

  constructor(private readonly scenario: ReplyScenario) {}

  async complete(_request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    this.calls++;
    const isFirst = this.calls === 1;
    const text = isFirst
      ? this.scenario.understanding === 'invalid'
        ? 'this is not valid json'
        : JSON.stringify(this.scenario.understanding)
      : JSON.stringify(this.scenario.generation ?? { reply: '', grounded: false });
    return { text, tokensIn: 100, tokensOut: 30, model: 'scenario-model' };
  }

  async embedBatch(_request: LlmEmbeddingRequest): Promise<LlmEmbeddingResult> {
    return { embeddings: [[0]], tokensIn: 1, model: 'scenario-embed' };
  }

  async embed(): Promise<number[]> {
    return [0];
  }
}

function makeEngine(
  scenario: ReplyScenario,
): { engine: ReplyEngineService; provider: ScenarioProvider } {
  const provider = new ScenarioProvider(scenario);
  return {
    provider,
    engine: new ReplyEngineService(
      env,
      {
        chatProviderName: () => 'mistral',
        createChat: () => provider,
        createChatWithFallback: () => provider,
        fallbackChatProviderName: () => undefined,
        defaultChatModel: () => 'test-model',
        reliableJsonMode: () => true,
        reliableJsonSchema: () => true,
      } as unknown as LlmFactory,
      {
        retrieve: async () => scenario.retrieval,
      } as unknown as KnowledgeService,
      {
        load: async () => ({ aliases: [], knownAreas: ['Dubai Marina'] }),
      } as unknown as AreaResolverService,
      { record: async () => undefined } as unknown as UsageService,
    ),
  };
}

describe('reply scenario suite (33 deterministic scenarios)', () => {
  it('covers at least 25 scenarios across all supported languages', () => {
    expect(REPLY_SCENARIOS.length).toBeGreaterThanOrEqual(25);
    const groups = new Set(REPLY_SCENARIOS.map((scenario) => scenario.group));
    expect(groups).toEqual(new Set(['arabic', 'english', 'mixed', 'arabizi', 'french']));
  });

  it.each(REPLY_SCENARIOS.map((scenario) => [scenario.id, scenario] as const))(
    '%s',
    async (_id, scenario) => {
      const { engine } = makeEngine(scenario);
      const outcome = await engine.compose({
        tenant: {
          id: 'tenant-1',
          slug: 'horizon-realty-dubai',
          name: 'Horizon Realty',
          languages: ['ar', 'en', 'fr'],
          timezone: 'Asia/Dubai',
          tone: 'friendly, professional',
          openingHours: {},
          escalation: {},
          retrievalConfig: {},
          alertConfig: null,
          retentionConfig: null,
          replyConfig: resolveReplyConfig(undefined),
        },
        conversation: { unclearTurns: scenario.conversationUnclearTurns ?? 0 },
        history: [],
        messages: [{ body: scenario.text, type: 'text' }],
        conversationId: 'conv-1',
      });

      expect(outcome.decision.action).toBe(scenario.expected.action);
      if (scenario.expected.action === 'handoff') {
        expect(outcome.decision).toMatchObject({ reason: scenario.expected.reason });
      }
      if (scenario.expected.action === 'send' && scenario.expected.textIncludes) {
        expect(outcome.decision).toMatchObject({
          text: expect.stringContaining(scenario.expected.textIncludes),
        });
      }
    },
  );
});
