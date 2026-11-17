import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  RawBodyRequest,
  Req,
  UseFilters,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common/auth/public.decorator';
import { logger } from '../common/logger';
import { ChannelRegistry } from '../channels/channel.registry';
import type { ChannelName } from '../channels/channel-connector.interface';
import { InboundQueueProducer } from '../queue/inbound-queue.producer';
import type { WebhookEnvelopeJob } from '../queue/webhook-envelope.job';
import { ForbiddenWebhookError } from './webhook-verification.error';
import { WebhookExceptionFilter } from './webhook-exception.filter';
import { WhatsappSignatureService } from './whatsapp-signature.service';

/**
 * Channel webhooks. Contract: acknowledge immediately (HTTP 200), never do
 * heavy processing in the request path — the raw payload is pushed to the
 * `inbound` queue and parsing/tenant resolution happens in the worker.
 *
 * Security:
 * - GET: hub.challenge echoed back exactly as received, as plain text.
 * - POST: X-Hub-Signature-256 verified over the RAW body (HMAC-SHA256,
 *   constant-time compare). Invalid or missing → rejected, logged WITHOUT
 *   payload details.
 */
@Public()
@UseFilters(WebhookExceptionFilter)
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly channels: ChannelRegistry,
    private readonly producer: InboundQueueProducer,
    private readonly signature: WhatsappSignatureService,
  ) {}

  /** Meta-style verification (hub.mode / hub.verify_token / hub.challenge). */
  @Get(':channel')
  verify(
    @Param('channel') channel: string,
    @Query() query: Record<string, string>,
  ): string {
    const connector = this.channels.get(channel as ChannelName);
    const result = connector.verifyWebhook(query);
    if (result.ok) {
      // Plain text, exactly the challenge string Meta sent.
      return result.challenge ?? '';
    }
    throw new ForbiddenWebhookError();
  }

  /**
   * Receive endpoint: verify signature → enqueue → ack. Parsing, tenant
   * resolution and persistence all happen in the queue consumer.
   */
  @Post(':channel')
  @HttpCode(HttpStatus.OK)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Param('channel') channel: string,
    @Headers('x-hub-signature-256') signature: string | undefined,
  ): Promise<{ received: boolean }> {
    const connector = this.channels.get(channel as ChannelName);

    if (!this.signature.verify(req.rawBody, signature)) {
      // Log without payload details (the body may contain personal data).
      logger.warn({
        msg: 'webhook signature rejected',
        channel: connector.channel,
        reason: this.signature.isConfigured
          ? 'invalid or missing x-hub-signature-256'
          : 'WHATSAPP_APP_SECRET not configured',
      });
      throw new ForbiddenWebhookError();
    }

    // JSON body parsed by Nest; the raw bytes were used for the signature.
    const job: WebhookEnvelopeJob = {
      channel: connector.channel,
      rawPayload: (req.body as Record<string, unknown>) ?? {},
      receivedAt: new Date().toISOString(),
    };

    const jobId = await this.producer.enqueueWebhookEnvelope(job);
    logger.info({
      msg: 'webhook envelope enqueued',
      channel: connector.channel,
      jobId,
    });
    return { received: true };
  }
}
