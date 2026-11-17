import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { ConversationsService } from '../../conversations/conversations.service';
import type { ConversationMessage } from '../../conversations/conversations.types';
import { LeadsService } from '../../leads/leads.service';
import type { LeadUpsertInput } from '../../leads/leads.types';
import { NotificationService } from '../../notifications/notification.service';
import { ReplyEngineService } from '../../reply/reply-engine.service';
import type {
  ConversationEntities,
  EngineHistoryMessage,
  EngineMessage,
} from '../../reply/reply.types';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

@Injectable()
export class ReplyEngineStep implements PipelineStep {
  readonly name = 'reply-engine';

  constructor(
    private readonly engine: ReplyEngineService,
    private readonly conversations: ConversationsService,
    private readonly leads: LeadsService,
    private readonly notifications: NotificationService,
  ) {}

  async execute(context: PipelineContext): Promise<void> {
    if (context.preAction) return;
    const tenant = context.tenant;
    const conversation = context.conversation;
    if (!tenant || !conversation) return;

    const messages: EngineMessage[] = (context.messages ?? []).map((message) => ({
      id: message.id,
      body: message.body ?? '',
      type: message.type,
      createdAt: message.createdAt,
    }));
    if (messages.length === 0) {
      messages.push({
        body: context.event.text ?? '',
        type: context.event.type,
        createdAt: new Date(context.event.receivedAt),
      });
    }

    const currentIds = new Set(messages.map((message) => message.id).filter(Boolean));
    const history: EngineHistoryMessage[] = await this.loadHistory(
      context,
      currentIds,
      tenant.replyConfig.historyMessages,
    );

    const outcome = await this.engine.compose({
      tenant,
      conversation: {
        language: conversation.language,
        summary: conversation.summary,
        entities: conversation.entities as ConversationEntities | undefined,
        unclearTurns: conversation.unclearTurns,
      },
      history,
      messages,
      conversationId: context.conversationId,
    });

    context.replyOutcome = outcome;
    context.confidenceSignal = outcome.retrieval.confidence;

    await this.conversations.saveReplyMemory(context.tenantId, context.conversationId, {
      language: outcome.understanding.language,
      summary: outcome.summary,
      entities: outcome.entities as Record<string, unknown>,
      unclearTurns: outcome.understanding.unclear
        ? conversation.unclearTurns + 1
        : 0,
    });

    context.leadId = await this.upsertLead(context, outcome);
    await this.scheduleLeadAlerts(context, outcome);

    logger.info({
      msg: 'reply engine decision',
      action: outcome.decision.action,
      reason: outcome.decision.action === 'handoff' ? outcome.decision.reason : undefined,
      language: outcome.understanding.language,
      intent: outcome.understanding.intent,
      confidence: outcome.retrieval.confidence,
      latencyMs: outcome.timings.total,
      understandingMs: outcome.timings.understanding,
      retrievalMs: outcome.timings.retrieval,
      generationMs: outcome.timings.generation,
      verificationMs: outcome.timings.verification,
    });
  }

  private async loadHistory(
    context: PipelineContext,
    currentIds: Set<string | undefined>,
    limit: number,
  ): Promise<EngineHistoryMessage[]> {
    if (limit <= 0) return [];
    const rows: ConversationMessage[] = await this.conversations.getRecentMessages(
      context.tenantId,
      context.conversationId,
      limit + currentIds.size,
    );
    return rows
      .filter((row) => !currentIds.has(row.id))
      .slice(-limit)
      .map((row) => ({
        direction: row.direction,
        body: row.body ?? '',
        createdAt: row.createdAt,
      }));
  }

  private async upsertLead(
    context: PipelineContext,
    outcome: NonNullable<PipelineContext['replyOutcome']>,
  ): Promise<string | undefined> {
    const conversation = context.conversation;
    const tenant = context.tenant;
    if (!conversation || !tenant) return undefined;
    const entities = outcome.entities as ConversationEntities;
    const viewingRequest = outcome.understanding.intent === 'viewing_request';
    const input: LeadUpsertInput = {
      conversationId: context.conversationId,
      channelContactRef: conversation.channelContactRef,
      phone: conversation.channelContactRef,
      ...(entities.purpose === 'buy' || entities.purpose === 'rent' ? { intent: entities.purpose } : {}),
      ...(typeof entities.budgetMin === 'number' ? { budgetMin: entities.budgetMin } : {}),
      ...(typeof entities.budgetMax === 'number' ? { budgetMax: entities.budgetMax } : {}),
      ...(typeof entities.currency === 'string' ? { currency: entities.currency } : {}),
      ...(typeof entities.area === 'string' ? { area: entities.area } : {}),
      ...(typeof entities.bedrooms === 'number' ? { bedrooms: entities.bedrooms } : {}),
      ...(typeof entities.propertyType === 'string' ? { propertyType: entities.propertyType } : {}),
      ...(typeof (entities as Record<string, unknown>)['timeline'] === 'string' ? { timeline: (entities as Record<string, unknown>)['timeline'] as string } : {}),
      language: outcome.understanding.language,
      sourceChannel: conversation.channel as LeadUpsertInput['sourceChannel'],
      signals: {
        viewingRequest,
        explicitViewingIntent: viewingRequest,
        askedForHuman: outcome.understanding.wantsHuman,
      },
      scoringConfig: (tenant.alertConfig as Record<string, unknown> | null)?.['scoring'] ?? (tenant.escalation as Record<string, unknown> | null)?.['scoring'],
    };
    try {
      const result = await this.leads.upsert(context.tenantId, input);
      context.leadScoring = {
        previousScore: result.previousScore,
        becameHot: result.becameHot,
        meaningfulUpgrade: result.meaningfulUpgrade,
        score: result.lead.score,
        reasons: result.lead.scoreReasons,
      };
      context.lead = result.lead;
      return result.lead.id;
    } catch (error) {
      logger.warn({
        msg: 'lead upsert failed (non-fatal)',
        reason: String((error as Error).message).slice(0, 160),
      });
      return undefined;
    }
  }

  private async scheduleLeadAlerts(
    context: PipelineContext,
    outcome: NonNullable<PipelineContext['replyOutcome']>,
  ): Promise<void> {
    try {
      const lead = context.lead ?? null;
      const scoring = context.leadScoring;
      const gist = (context.messages ?? [])
        .map((m) => m.body)
        .filter(Boolean)
        .join(' ')
        .slice(0, 140);
      const base = {
        tenantId: context.tenantId,
        conversationId: context.conversationId,
        lead,
        lastMessageGist: gist,
        customerPhone: context.conversation?.channelContactRef,
        explicitHumanRequest: outcome.understanding.wantsHuman,
      };

      if (scoring?.becameHot) {
        await this.notifications.scheduleForContext({
          ...base,
          trigger: 'lead_hot',
          why: `Score hot: ${(scoring.reasons || []).join(', ')}`,
          urgent: true,
        });
      } else if (scoring?.meaningfulUpgrade) {
        await this.notifications.scheduleForContext({
          ...base,
          trigger: 'lead_upgraded',
          why: `Score upgraded ${scoring.previousScore ?? 'cold'}→${scoring.score}: ${(scoring.reasons || []).join(', ')}`,
          urgent: scoring.score === 'hot',
        });
      }

      if (outcome.understanding.intent === 'viewing_request') {
        await this.notifications.scheduleForContext({
          ...base,
          trigger: 'viewing_request',
          why: 'Customer requested a viewing',
          urgent: true,
        });
      }
    } catch (error) {
      logger.warn({ msg: 'lead alert scheduling failed (non-fatal)', reason: String((error as Error).message).slice(0, 160) });
    }
  }
}
