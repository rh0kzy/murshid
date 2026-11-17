import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { safeMessageRef } from '../../common/pii';
import { ChannelRegistry } from '../../channels/channel.registry';
import type { OutboundSendResult } from '../../channels/channel-connector.interface';
import { CustomerServiceWindowExpiredError } from '../../channels/meta-errors';
import { ConversationsService } from '../../conversations/conversations.service';
import { HandoffService } from '../../handoff/handoff.service';
import type { HandoffReasonValue } from '../../handoff/handoff.types';
import { holdingFor } from '../../reply/reply-engine.service';
import { replyLanguageFor } from '../../reply/reply.types';
import { UsageService } from '../../usage/usage.service';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 4 — deliver or hand off.
 *
 * - `send` decisions go through the 24h customer-service window check and the
 *   channel connector, then persist the outbound row + message usage.
 * - `handoff` decisions create a durable handoff (reason + summary + lead
 *   fields), flip the conversation to handed_off and send exactly ONE holding
 *   message when the tenant enables it.
 * - state-guard pre-actions either stay silent (own number, opt-out, already
 *   handed off, loop cap) or send the polite ask-to-type text for media.
 */
@Injectable()
export class ReplyOrHandoffStep implements PipelineStep {
  readonly name = 'reply-or-handoff';

  constructor(
    private readonly channels: ChannelRegistry,
    private readonly conversations: ConversationsService,
    private readonly handoffs: HandoffService,
    private readonly usage: UsageService,
  ) {}

  async execute(context: PipelineContext): Promise<void> {
    if (context.preAction === 'media_ask') {
      if (context.mediaText) await this.sendSafely(context, context.mediaText);
      return;
    }
    if (context.preAction === 'media_handoff') {
      await this.raiseHandoff(context, 'media_unsupported');
      await this.sendHolding(context);
      return;
    }
    if (context.preAction === 'loop_limit') {
      // The cap exists to stop outbound spam: record the handoff, send nothing.
      await this.raiseHandoff(context, 'loop_limit');
      return;
    }
    if (context.preAction) return; // own number, opt-out, already handed off

    const outcome = context.replyOutcome;
    const tenant = context.tenant;
    if (!outcome || !tenant) return;

    if (outcome.decision.action === 'send') {
      await this.sendSafely(context, outcome.decision.text);
      return;
    }
    if (outcome.decision.action === 'skip') {
      logger.info({ msg: 'reply skipped', reason: outcome.decision.reason });
      return;
    }

    const reason = outcome.decision.reason;
    const handoff = await this.raiseHandoff(context, reason, outcome.decision.detail);
    const holding =
      outcome.decision.holdingText ??
      (tenant.replyConfig.holdingMessageEnabled
        ? holdingFor(tenant, outcome.understanding.language)
        : undefined);
    if (holding) {
      await this.sendSafely(context, holding);
    }
    logger.info({
      msg: 'handoff raised',
      handoffId: handoff?.id,
      reason,
      hasHoldingMessage: Boolean(holding),
    });
  }

  /** One holding message per handoff, localized, only when enabled. */
  private async sendHolding(context: PipelineContext, explicit?: string): Promise<void> {
    const tenant = context.tenant;
    const conversation = context.conversation;
    if (!tenant || !conversation) return;
    const holding =
      explicit ??
      (tenant.replyConfig.holdingMessageEnabled
        ? tenant.replyConfig.holdingMessages[
            replyLanguageFor(
              context.replyOutcome?.understanding.language ?? conversation.language,
            )
          ]
        : undefined);
    if (holding) await this.sendSafely(context, holding);
  }

  private async raiseHandoff(
    context: PipelineContext,
    reason: HandoffReasonValue,
    detail?: string,
  ): Promise<{ id: string } | undefined> {
    const outcome = context.replyOutcome;
    const conversation = context.conversation;
    const tenant = context.tenant;
    if (!conversation || !tenant) return undefined;

    context.handoffReason = reason;
    try {
      const handoff = await this.handoffs.raise(context.tenantId, {
        conversationId: context.conversationId,
        leadId: context.leadId,
        reason,
        context: {
          detail,
          summary: outcome?.summary ?? conversation.summary,
          entities: outcome?.entities ?? conversation.entities,
          language: outcome?.understanding.language ?? conversation.language,
          intent: outcome?.understanding.intent,
          sentiment: outcome?.understanding.sentiment,
          confidence: outcome?.retrieval.confidence,
          timings: outcome?.timings,
          lastMessageRef: safeMessageRef(context.event.providerMessageId),
        },
      });
      return { id: handoff.id };
    } catch (error) {
      logger.error({
        msg: 'handoff persistence failed',
        reason: String((error as Error).message).slice(0, 200),
      });
      return undefined;
    }
  }

  /** Send one message; blocked windows and send errors are recorded, not thrown. */
  private async sendSafely(context: PipelineContext, body: string): Promise<void> {
    if (!body.trim()) return;
    const window = await this.conversations.getFreeFormWindow(context.conversationId);
    if (!window.allowed) {
      logger.warn({
        msg: 'reply blocked: customer service window expired',
        conversationId: context.conversationId,
      });
      await this.conversations.appendOutboundMessage(context.tenantId, context.conversationId, {
        channel: context.event.channel,
        body,
        deliveryStatus: 'blocked',
        failureReason: 'customer_service_window_expired',
      });
      return;
    }

    try {
      const result = await this.channels
        .get(context.event.channel)
        .send({
          tenantId: context.tenantId,
          accountRef: context.event.accountRef,
          to: context.event.senderRef,
          text: body,
        });
      await this.recordOutbound(context, body, 'sent', undefined, result);
    } catch (error) {
      const reason =
        error instanceof CustomerServiceWindowExpiredError
          ? 'customer_service_window_expired'
          : String((error as Error).message).slice(0, 200);
      logger.error({
        msg: 'outbound send failed',
        conversationId: context.conversationId,
        messageRef: safeMessageRef(context.event.providerMessageId),
        reason,
      });
      await this.recordOutbound(context, body, 'failed', reason);
    }
  }

  private async recordOutbound(
    context: PipelineContext,
    body: string,
    status: 'sent' | 'blocked' | 'failed',
    failureReason: string | undefined,
    sendResult?: OutboundSendResult,
  ): Promise<void> {
    await this.conversations.appendOutboundMessage(context.tenantId, context.conversationId, {
      channel: context.event.channel,
      body,
      deliveryStatus: status,
      failureReason,
      providerMessageId: sendResult?.providerMessageId, // status webhooks key on this
    });
    if (status === 'sent') {
      await this.usage.record(context.tenantId, {
        kind: 'message',
        conversationId: context.conversationId,
      });
    }
  }
}
