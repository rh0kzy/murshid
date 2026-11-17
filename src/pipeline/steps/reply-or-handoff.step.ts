import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { safeMessageRef } from '../../common/pii';
import { ChannelRegistry } from '../../channels/channel.registry';
import type { InboundEvent, OutboundSendResult } from '../../channels/channel-connector.interface';
import { CustomerServiceWindowExpiredError } from '../../channels/meta-errors';
import { UsageService } from '../../usage/usage.service';
import { ConversationsService } from '../../conversations/conversations.service';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 7 — final decision: send the reply on the originating channel, or
 * escalate to a human agent (hot lead, low confidence, off-hours).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * TEMPORARY REPLY — fixed-text acknowledgement per detected language.
 * This is NOT the reply engine: it proves the full send path (window check,
 * Graph API, outbound persistence, usage) end to end. TODO(reply-engine):
 * replace this fixed text with draft-reply generation (retrieval + LLM +
 * confidence scoring feeding steps 5 and 6).
 * ═══════════════════════════════════════════════════════════════════════════
 */
@Injectable()
export class ReplyOrHandoffStep implements PipelineStep {
  readonly name = 'reply-or-handoff';

  constructor(
    private readonly channels: ChannelRegistry,
    private readonly conversations: ConversationsService,
    private readonly usage: UsageService,
  ) {}

  async execute(context: PipelineContext): Promise<void> {
    // TODO(reply-engine): the real reply text comes from steps 5 (retrieval)
    // and the LLM. Until then, a fixed acknowledgement is sent per language.
    const reply = temporaryAcknowledgement(context.event, context.language);

    // Free-form messages require an open 24h customer service window.
    const window = await this.conversations.getFreeFormWindow(context.conversationId);
    if (!window.allowed) {
      logger.warn({
        msg: 'reply blocked: customer service window expired',
        conversationId: context.conversationId,
      });
      await this.conversations.appendOutboundMessage(
        context.tenantId,
        context.conversationId,
        {
          channel: context.event.channel,
          body: reply,
          deliveryStatus: 'blocked',
          failureReason: 'customer_service_window_expired',
        },
      );
      return;
    }

    try {
      const result = await this.channels
        .get(context.event.channel)
        .send({
          tenantId: context.tenantId,
          accountRef: context.event.accountRef,
          to: context.event.senderRef,
          text: reply,
        });
      await this.recordOutbound(context, reply, 'sent', undefined, result);
    } catch (error) {
      await this.recordSendFailure(context, reply, error);
      throw error; // Bubble up so BullMQ retries transient failures.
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
    await this.usage.record(context.tenantId, {
      kind: 'message',
      conversationId: context.conversationId,
    });
  }

  private async recordSendFailure(context: PipelineContext, reply: string, error: unknown): Promise<void> {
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
    await this.recordOutbound(context, reply, 'failed', reason);
  }
}

/** TEMPORARY fixed-text acknowledgements — see class comment. */
export function temporaryAcknowledgement(
  _event: InboundEvent,
  language: string | undefined,
): string {
  if (language === 'ar') {
    return 'شكرًا لتواصلك معنا! تم استلام رسالتك وسيرد عليك أحد مستشارينا في أقرب وقت.';
  }
  return 'Thank you for reaching out! We received your message and an advisor will reply shortly.';
}
