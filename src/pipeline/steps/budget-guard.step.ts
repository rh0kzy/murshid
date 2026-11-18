import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { ConversationsService } from '../../conversations/conversations.service';
import { NotificationService } from '../../notifications/notification.service';
import { UsageService } from '../../usage/usage.service';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * M6 budget gate. Runs BEFORE the reply engine so a cap prevents any further
 * LLM call. One alert per tenant per day (fixed dedupe family + 24h cooldown);
 * the single holding message is sent by reply-or-handoff on `budget_limit`.
 */
@Injectable()
export class BudgetGuardStep implements PipelineStep {
  readonly name = 'budget-guard';

  constructor(
    private readonly conversations: ConversationsService,
    private readonly usage: UsageService,
    private readonly notifications: NotificationService,
  ) {}

  async execute(context: PipelineContext): Promise<void> {
    if (context.preAction || !context.tenant || !context.conversation) return;
    const config = context.tenant.replyConfig;

    let reason: 'customer_messages' | 'llm_calls' | 'cost' | undefined;
    const since = new Date(Date.now() - 60 * 60 * 1_000);
    const inbound = await this.conversations.countInboundSince(
      context.tenantId,
      context.conversationId,
      since,
    );
    if (inbound > config.maxCustomerMessagesPerHour) {
      reason = 'customer_messages';
    } else {
      const daily = await this.usage.getDailyLlmUsage(context.tenantId);
      if (daily.calls > config.maxLlmCallsPerDay) reason = 'llm_calls';
      else if (daily.costUsd > config.maxCostUsdPerDay) reason = 'cost';
    }
    if (!reason) return;

    context.preAction = 'budget_limit';
    context.budgetReason = reason;
    logger.warn({ msg: 'budget cap reached, stopping LLM calls', tenantId: context.tenantId, reason });

    try {
      await this.notifications.scheduleForContext(
        {
          tenantId: context.tenantId,
          conversationId: context.conversationId,
          trigger: 'handoff',
          handoffReason: 'budget_limit',
          why: `Budget cap reached: ${reason}`,
          urgent: false,
        },
        { cooldownMinutes: 1_440 },
      );
    } catch (error) {
      logger.warn({ msg: 'budget alert failed (non-fatal)', reason: String((error as Error).message).slice(0, 120) });
    }
  }
}
