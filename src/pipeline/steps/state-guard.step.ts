import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { maskPhoneNumber } from '../../common/pii';
import { ConversationsService } from '../../conversations/conversations.service';
import { replyLanguageFor } from '../../reply/reply.types';
import { isOptOut, normalizePhone } from '../../reply/text-analysis';
import { TenantsService } from '../../tenants/tenants.service';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 2 — state guard. Loads the tenant's reply settings and the
 * conversation memory, then applies every "do not reply" rule BEFORE any
 * model call:
 *
 * - messages from the business's own numbers are ignored,
 * - opt-out words are recorded and silence the thread permanently,
 * - handed-off / opted-out conversations never get bot replies,
 * - loop protection caps bot replies per hour,
 * - voice/image-only turns get a polite ask-to-type or a handoff, per tenant.
 *
 * Everything else continues to the reply engine with settings + memory in the
 * context (one DB read, shared by the next steps).
 */
@Injectable()
export class StateGuardStep implements PipelineStep {
  readonly name = 'state-guard';

  constructor(
    private readonly tenants: TenantsService,
    private readonly conversations: ConversationsService,
  ) {}

  async execute(context: PipelineContext): Promise<void> {
    const [tenant, conversation] = await Promise.all([
      this.tenants.getReplySettings(context.tenantId),
      this.conversations.getState(context.tenantId, context.conversationId),
    ]);
    if (!tenant || !conversation) {
      logger.warn({ msg: 'state guard: tenant or conversation missing, skipping' });
      context.preAction = 'already_handed_off';
      return;
    }
    context.tenant = tenant;
    context.conversation = conversation;
    const config = tenant.replyConfig;

    // Business-owned numbers: never answer ourselves / the agency's devices.
    const sender = normalizePhone(context.event.senderRef);
    const ownNumbers = config.businessPhoneNumbers.map(normalizePhone).filter(Boolean);
    if (sender && ownNumbers.includes(sender)) {
      logger.info({ msg: 'state guard: message from business number ignored' });
      context.preAction = 'ignore_own_number';
      return;
    }

    // Opt-out is permanent: record it, then never reply again.
    if (conversation.optOutAt) {
      context.preAction = 'opt_out';
      return;
    }
    const turnText = (context.messages ?? [])
      .map((message) => message.body ?? '')
      .join('\n')
      .trim();
    if (turnText && isOptOut(turnText, config.optOutWords)) {
      await this.conversations.markOptOut(context.tenantId, context.conversationId);
      logger.info({ msg: 'state guard: customer opted out, conversation closed' });
      context.preAction = 'opt_out';
      return;
    }

    // A human owns the thread after a handoff until an admin resumes it.
    if (conversation.status === 'handed_off') {
      logger.info({ msg: 'state guard: conversation handed off, no bot reply' });
      context.preAction = 'already_handed_off';
      return;
    }

    // Loop protection: a hard cap on bot replies in a rolling hour.
    const since = new Date(Date.now() - 60 * 60 * 1000);
    const repliesLastHour = await this.conversations.countOutboundSince(
      context.tenantId,
      context.conversationId,
      since,
    );
    if (repliesLastHour >= config.maxRepliesPerHour) {
      logger.warn({
        msg: 'state guard: hourly reply cap reached, handing off',
        repliesLastHour,
        cap: config.maxRepliesPerHour,
      });
      context.preAction = 'loop_limit';
      context.handoffReason = 'loop_limit';
      return;
    }

    // Voice notes / images: never guess from a media-only turn.
    if (!turnText) {
      const language = replyLanguageFor(conversation.language ?? tenant.languages[0]);
      if (config.mediaHandling === 'ask_to_type') {
        context.preAction = 'media_ask';
        context.mediaText = config.askToTypeMessages[language];
      } else {
        context.preAction = 'media_handoff';
        context.handoffReason = 'media_unsupported';
      }
    }

    logger.debug({
      msg: 'state guard done',
      senderRef: maskPhoneNumber(context.event.senderRef),
      status: conversation.status,
      preAction: context.preAction ?? 'none',
    });
  }
}
