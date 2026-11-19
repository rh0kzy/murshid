import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { logger } from '../common/logger';
import { estimateCostUsd } from '../llm/pricing';
import { LlmFactory } from '../llm/llm.factory';
import { assertDataPolicyAllowed, dataPolicyForProvider } from '../llm/data-policy';
import { structuredComplete } from '../llm/structured-output';
import type { ChatProvider } from '../llm/llm-provider.interface';
import { KnowledgeService } from '../knowledge/knowledge.service';
import type { RetrievalFilters, RetrievalResult } from '../knowledge/retrieval.types';
import { UsageService } from '../usage/usage.service';
import { AreaResolverService } from './area-resolver.service';
import { parseGeneration, sanitizeReply } from './generation.schema';
import {
  buildGenerationPrompt,
  buildUnderstandingPrompt,
  createPromptNonce,
  strictJsonMessage,
} from './prompts';
import { confidenceRank, type ReplyConfig } from './reply.config';
import type {
  ConversationEntities,
  DetectedLanguage,
  EngineInput,
  LlmUsageRecord,
  ReplyDecision,
  ReplyOutcome,
  ReplyTimings,
  RetrievalSnapshot,
  Understanding,
} from './reply.types';
import { replyLanguageFor } from './reply.types';
import {
  analyzeText,
  buildRollingSummary,
  heuristicUnderstanding,
  mergeEntities,
} from './text-analysis';
import { parseUnderstanding } from './understanding.schema';
import { verifyGroundedReply } from './verifier';
import type { ValidatedUnderstanding } from './understanding.schema';

/**
 * The chat reply engine: one structured understanding call, one grounded
 * generation call, no other LLM calls (retrieval embeddings are separate and
 * already tenant-accounted). The engine is side-effect free apart from usage
 * accounting: persistence, sending and handoff records belong to the pipeline.
 */
@Injectable()
export class ReplyEngineService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly llmFactory: LlmFactory,
    private readonly knowledge: KnowledgeService,
    private readonly areas: AreaResolverService,
    private readonly usage: UsageService,
  ) {}

  async compose(input: EngineInput): Promise<ReplyOutcome> {
    const started = Date.now();
    const timings: ReplyTimings = {
      understanding: 0,
      retrieval: 0,
      generation: 0,
      verification: 0,
      total: 0,
    };
    const usage: LlmUsageRecord[] = [];
    const config = input.tenant.replyConfig;
    const chatProviderName = this.llmFactory.chatProviderName(config.chatProvider);
    const provider = this.llmFactory.createChat(config.chatProvider);
    const model = config.model ?? this.llmFactory.defaultChatModel(chatProviderName);
    const reliableJsonMode = this.llmFactory.reliableJsonMode(config.chatProvider);
    const customerText = input.messages
      .map((message) => message.body)
      .filter(Boolean)
      .join('\n')
      .trim();
    const aliases = await this.safeLoadAreas(input.tenant.id);

    // Data-policy guard: a may-train provider must never receive real customer
    // messages. Blocking is explicit (handoff + clear log), never a silent skip.
    try {
      assertDataPolicyAllowed({
        providerName: chatProviderName,
        policy: dataPolicyForProvider(chatProviderName, this.env),
        isDemoTenant: input.tenant.isDemo ?? false,
        allowRealTenantOverride: this.env.ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS,
      });
    } catch (error) {
      logger.error({
        msg: 'LLM call blocked by data policy',
        tenantId: input.tenant.id,
        provider: chatProviderName,
        reason: String((error as Error).message).slice(0, 200),
      });
      const blocked = this.enrich(
        heuristicUnderstanding(
          customerText,
          aliases.aliases,
          aliases.knownAreas,
          input.tenant.languages,
          input.conversation.summary ?? '',
        ),
        customerText,
        aliases,
        input,
      );
      timings.total = Date.now() - started;
      return this.outcome(
        {
          action: 'handoff',
          reason: 'other',
          detail: 'data_policy_blocked',
          holdingText: input.tenant.replyConfig.holdingMessageEnabled
            ? holdingFor(input.tenant, blocked.language)
            : undefined,
        },
        blocked,
        {},
        blocked.summary,
        emptyRetrieval(),
        timings,
        usage,
      );
    }

    // ── 1. Understanding (one structured call; heuristic fallback) ─────────
    const understandingStarted = Date.now();
    const understanding = await this.understand(
      input,
      customerText,
      provider,
      model,
      reliableJsonMode,
      aliases,
      usage,
    );
    timings.understanding = Date.now() - understandingStarted;

    const entities = mergeEntities(input.conversation.entities, understanding.entities);
    const summary =
      understanding.summary ||
      buildRollingSummary(input.conversation.summary ?? '', customerText);
    const unclearTurns =
      input.conversation.unclearTurns + (understanding.unclear ? 1 : 0);

    const handoff = this.handoffForPreRetrieval(
      understanding,
      config,
      unclearTurns,
      input.tenant,
    );
    if (handoff) {
      timings.total = Date.now() - started;
      return this.outcome(
        handoff,
        understanding,
        entities,
        summary,
        emptyRetrieval(),
        timings,
        usage,
      );
    }
    if (understanding.intent === 'spam') {
      timings.total = Date.now() - started;
      return this.outcome(
        { action: 'skip', reason: 'spam' },
        understanding,
        entities,
        summary,
        emptyRetrieval(),
        timings,
        usage,
      );
    }

    // ── 2. Retrieval with structured filters ────────────────────────────────
    let retrieval: RetrievalResult;
    const retrievalStarted = Date.now();
    if (understanding.intent === 'greeting') {
      retrieval = {
        listings: [],
        faqs: [],
        confidence: 'low',
        topScore: null,
        gap: null,
        unavailable: false,
      };
    } else {
      retrieval = await this.knowledge.retrieve({
        tenantId: input.tenant.id,
        query: customerText,
        filters: toRetrievalFilters(entities),
      });
    }
    timings.retrieval = Date.now() - retrievalStarted;

    if (retrieval.unavailable) {
      timings.total = Date.now() - started;
      return this.outcome(
        handoffDecision('retrieval_unavailable', input.tenant, understanding, 'retrieval_error'),
        understanding,
        entities,
        summary,
        snapshot(retrieval),
        timings,
        usage,
      );
    }

    // ── 3. Confidence gate (per-tenant) ─────────────────────────────────────
    if (
      understanding.intent !== 'greeting' &&
      (retrieval.listings.length === 0 && retrieval.faqs.length === 0)
    ) {
      timings.total = Date.now() - started;
      return this.outcome(
        handoffDecision('low_confidence', input.tenant, understanding, 'no_retrieved_data'),
        understanding,
        entities,
        summary,
        snapshot(retrieval),
        timings,
        usage,
      );
    }
    if (
      understanding.intent !== 'greeting' &&
      confidenceRank(retrieval.confidence) < confidenceRank(config.minConfidence)
    ) {
      timings.total = Date.now() - started;
      return this.outcome(
        handoffDecision(
          'low_confidence',
          input.tenant,
          understanding,
          `confidence=${retrieval.confidence};gate=${config.minConfidence}`,
        ),
        understanding,
        entities,
        summary,
        snapshot(retrieval),
        timings,
        usage,
      );
    }

    // ── 4. Grounded generation (one call) ───────────────────────────────────
    const generationStarted = Date.now();
    const nonce = createPromptNonce();
    const generatedOutcome = await structuredComplete({
      reliableJsonMode,
      call: async (opts) => {
        const started = Date.now();
        const result = await provider.complete({
          model,
          temperature: 0.2,
          maxTokens: 420,
          responseFormat: opts.responseFormat,
          messages: [
            ...buildGenerationPrompt({
              tenant: input.tenant,
              understanding,
              summary,
              history: input.history,
              customerText,
              listings: retrieval.listings,
              faqs: retrieval.faqs,
              maxChars: config.maxReplyChars,
              nonce,
            }),
            ...(opts.strict ? [strictJsonMessage()] : []),
          ],
        });
        const record: LlmUsageRecord = {
          step: 'generation',
          model: result.model,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          costEstimate: estimateCostUsd(this.env, result.model, result.tokensIn, result.tokensOut),
          latencyMs: Date.now() - started,
        };
        usage.push(record);
        await this.recordUsage(input.tenant.id, record, input.conversationId);
        return result;
      },
      parse: parseGeneration,
    });
    const generated = generatedOutcome.value;
    timings.generation = Date.now() - generationStarted;

    if (!generated) {
      timings.total = Date.now() - started;
      return this.outcome(
        handoffDecision('other', input.tenant, understanding, 'generation_invalid'),
        understanding,
        entities,
        summary,
        snapshot(retrieval),
        timings,
        usage,
      );
    }

    const cleaned = sanitizeReply(generated.reply, config.maxReplyChars);

    // ── 5. Verifier (no extra LLM call) ─────────────────────────────────────
    const verificationStarted = Date.now();
    const verification = verifyGroundedReply(cleaned, {
      listings: retrieval.listings,
      faqs: retrieval.faqs,
      tenantConfig: { tenant: input.tenant, replyConfig: config },
    });
    timings.verification = Date.now() - verificationStarted;

    if (!verification.ok) {
      logger.warn({
        msg: 'reply verifier rejected draft, handing off',
        tenantId: input.tenant.id,
        violations: verification.violations.map((violation) => violation.kind),
        count: verification.violations.length,
      });
      timings.total = Date.now() - started;
      return this.outcome(
        handoffDecision(
          'verifier_mismatch',
          input.tenant,
          understanding,
          verification.violations.map((v) => v.kind).join(','),
        ),
        understanding,
        entities,
        summary,
        snapshot(retrieval),
        timings,
        usage,
      );
    }

    if (!generated.grounded || !cleaned) {
      timings.total = Date.now() - started;
      return this.outcome(
        {
          action: 'handoff',
          reason: 'low_confidence',
          detail: 'model_reported_insufficient_grounding',
          holdingText: holdingFor(input.tenant, understanding.language),
        },
        understanding,
        entities,
        summary,
        snapshot(retrieval),
        timings,
        usage,
      );
    }

    timings.total = Date.now() - started;
    return this.outcome(
      { action: 'send', text: cleaned },
      understanding,
      entities,
      summary,
      snapshot(retrieval),
      timings,
      usage,
    );
  }

  private async understand(
    input: EngineInput,
    customerText: string,
    provider: ChatProvider,
    model: string,
    reliableJsonMode: boolean,
    aliases: { aliases: Array<{ alias: string; canonicalName: string }>; knownAreas: string[] },
    usage: LlmUsageRecord[],
  ): Promise<Understanding> {
    const nonce = createPromptNonce();
    const outcome = await structuredComplete({
      reliableJsonMode,
      call: async (opts) => {
        const started = Date.now();
        const result = await provider.complete({
          model,
          temperature: 0,
          maxTokens: 650,
          responseFormat: opts.responseFormat,
          messages: [
            ...buildUnderstandingPrompt({
              tenant: input.tenant,
              previousSummary: input.conversation.summary ?? '',
              previousEntities: input.conversation.entities ?? {},
              history: input.history,
              customerText,
              nonce,
            }),
            ...(opts.strict ? [strictJsonMessage()] : []),
          ],
        });
        const record: LlmUsageRecord = {
          step: 'understanding',
          model: result.model,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          costEstimate: estimateCostUsd(this.env, result.model, result.tokensIn, result.tokensOut),
          latencyMs: Date.now() - started,
        };
        usage.push(record);
        await this.recordUsage(input.tenant.id, record, input.conversationId);
        return result;
      },
      parse: parseUnderstanding,
    });
    if (outcome.value) return this.enrich(outcome.value, customerText, aliases, input);
    return this.enrich(
      heuristicUnderstanding(
        customerText,
        aliases.aliases,
        aliases.knownAreas,
        input.tenant.languages,
        input.conversation.summary ?? '',
      ),
      customerText,
      aliases,
      input,
    );
  }

  /** Fill gaps in model output with deterministic facts; OR safety flags. */
  private enrich(
    parsed: ValidatedUnderstanding,
    customerText: string,
    aliases: { aliases: Array<{ alias: string; canonicalName: string }>; knownAreas: string[] },
    input: EngineInput,
  ): Understanding {
    const analysis = analyzeText(
      customerText,
      aliases.aliases,
      aliases.knownAreas,
      input.tenant.languages,
    );
    const entities: ConversationEntities = {};
    const apply = (source: ConversationEntities | undefined): void => {
      for (const [key, value] of Object.entries(source ?? {})) {
        if (value !== null && value !== undefined && value !== '') entities[key] = value;
      }
    };
    // Deterministic analysis fills gaps; model values win where present.
    apply(analysis.entities);
    apply(parsed.entities as ConversationEntities);
    return {
      language: parsed.language,
      script: parsed.script,
      intent: parsed.intent,
      sentiment: parsed.sentiment,
      entities,
      summary:
        parsed.summary || buildRollingSummary(input.conversation.summary ?? '', customerText),
      wantsHuman: parsed.wantsHuman || analysis.wantsHuman || parsed.intent === 'human_request',
      isComplaint: parsed.isComplaint || analysis.isComplaint || parsed.intent === 'complaint',
      negotiation:
        parsed.negotiation || analysis.negotiation || parsed.intent === 'negotiation',
      legalTopic: parsed.legalTopic || analysis.legalTopic,
      unclear: parsed.unclear || analysis.unclear,
    };
  }

  private handoffForPreRetrieval(
    understanding: Understanding,
    config: ReplyConfig,
    unclearTurns: number,
    tenant: EngineInput['tenant'],
  ): ReplyDecision | null {
    const rules = config.handoff;
    if (understanding.legalTopic && rules.onLegalMortgageVisa) {
      return handoffDecision('legal_mortgage_visa', tenant, understanding, 'legal_topic');
    }
    if (understanding.wantsHuman || understanding.intent === 'human_request') {
      return handoffDecision('customer_requested', tenant, understanding, 'customer_asked');
    }
    if (understanding.isComplaint && rules.onComplaint) {
      return handoffDecision('complaint', tenant, understanding, 'complaint_detected');
    }
    if (
      (understanding.sentiment === 'angry' || understanding.sentiment === 'negative') &&
      rules.onNegativeSentiment
    ) {
      return handoffDecision(
        'negative_sentiment',
        tenant,
        understanding,
        `sentiment=${understanding.sentiment}`,
      );
    }
    if (understanding.negotiation && rules.onNegotiation) {
      return handoffDecision('negotiation', tenant, understanding, 'price_negotiation');
    }
    if (rules.onRepeatedFailure && unclearTurns >= rules.maxUnclearTurns) {
      return handoffDecision(
        'repeated_failure',
        tenant,
        understanding,
        `unclear_turns=${unclearTurns}`,
      );
    }
    if (understanding.intent === 'out_of_scope') {
      return handoffDecision('low_confidence', tenant, understanding, 'out_of_scope');
    }
    return null;
  }

  private async recordUsage(
    tenantId: string,
    record: LlmUsageRecord,
    conversationId: string | undefined,
  ): Promise<void> {
    await this.usage.record(tenantId, {
      kind: 'llm_completion',
      tokensIn: record.tokensIn,
      tokensOut: record.tokensOut,
      model: record.model,
      costEstimate: record.costEstimate,
      step: record.step,
      latencyMs: record.latencyMs,
      conversationId,
    });
  }

  private async safeLoadAreas(
    tenantId: string,
  ): Promise<{ aliases: Array<{ alias: string; canonicalName: string }>; knownAreas: string[] }> {
    try {
      return await this.areas.load(tenantId);
    } catch (error) {
      logger.warn({
        msg: 'area aliases unavailable, continuing without them',
        reason: String((error as Error).message).slice(0, 120),
      });
      return { aliases: [], knownAreas: [] };
    }
  }

  private outcome(
    decision: ReplyDecision,
    understanding: Understanding,
    entities: ConversationEntities,
    summary: string,
    retrieval: RetrievalSnapshot,
    timings: ReplyTimings,
    usage: LlmUsageRecord[],
  ): ReplyOutcome {
    return { decision, understanding, entities, summary, retrieval, timings, usage };
  }
}

function handoffDecision(
  reason: Extract<ReplyDecision, { action: 'handoff' }>['reason'],
  tenant: EngineInput['tenant'],
  understanding: Understanding,
  detail: string,
): ReplyDecision {
  return {
    action: 'handoff',
    reason,
    detail,
    holdingText: tenant.replyConfig.holdingMessageEnabled
      ? holdingFor(tenant, understanding.language)
      : undefined,
  };
}

export function holdingFor(
  tenant: EngineInput['tenant'],
  language: DetectedLanguage | string | undefined,
): string {
  const messages = tenant.replyConfig.holdingMessages;
  return messages[replyLanguageFor(language)];
}

export function toRetrievalFilters(entities: ConversationEntities): RetrievalFilters {
  const filters: RetrievalFilters = {};
  if (entities.purpose === 'buy') filters.purpose = 'sale';
  if (entities.purpose === 'rent') filters.purpose = 'rent';
  const budget = entities.budgetMax ?? entities.budgetMin;
  if (typeof budget === 'number' && Number.isFinite(budget)) filters.priceMax = budget;
  if (typeof entities.bedrooms === 'number') {
    filters.bedrooms = entities.bedrooms;
  }
  if (entities.area) filters.area = entities.area;
  if (entities.propertyType) filters.propertyType = entities.propertyType;
  return filters;
}

function emptyRetrieval(): RetrievalSnapshot {
  return { unavailable: false, confidence: 'low', topScore: null, listings: [], faqs: [] };
}

function snapshot(result: RetrievalResult): RetrievalSnapshot {
  return {
    unavailable: result.unavailable,
    confidence: result.confidence,
    topScore: result.topScore,
    listings: result.listings,
    faqs: result.faqs,
  };
}
