import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  RawBodyRequest,
  Req,
  UseFilters,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { Public } from '../common/auth/public.decorator';
import { logger } from '../common/logger';
import { ChannelRegistry } from '../channels/channel.registry';
import type { ChannelName } from '../channels/channel-connector.interface';
import { InboundQueueProducer } from '../queue/inbound-queue.producer';
import type { WebhookEnvelopeJob } from '../queue/webhook-envelope.job';
import { ForbiddenWebhookError } from './webhook-verification.error';
import { WebhookExceptionFilter } from './webhook-exception.filter';
import { WhatsappSignatureService } from './whatsapp-signature.service';
import { WebhookRateLimitService } from './webhook-rate-limit.service';
import { extractAccountRef } from './webhook-limits';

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
    private readonly rateLimit: WebhookRateLimitService,
    @Inject(ENV) private readonly env: Env,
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

    // M1: never log the body (or a slice of it) on rejection — it may contain PII.
    const bytes = req.rawBody?.length ?? 0;
    if (bytes > this.env.WEBHOOK_MAX_BODY_BYTES) {
      logger.warn({ msg: 'webhook rejected', channel: connector.channel, reason: 'body_too_large', bytes });
      throw new HttpException('payload too large', HttpStatus.PAYLOAD_TOO_LARGE);
    }

    const sourceKey = createHash('sha256').update(req.ip || 'unknown').digest('hex').slice(0, 16);
    const source = await this.rateLimit.check(
      `webhook:source:${connector.channel}:${sourceKey}`,
      this.env.WEBHOOK_RATE_LIMIT_PER_SOURCE,
      this.env.WEBHOOK_RATE_LIMIT_WINDOW_MS,
    );
    if (!source.ok) {
      logger.warn({ msg: 'webhook rejected', channel: connector.channel, reason: 'rate_limited', scope: 'source' });
      throw new HttpException('rate limited', HttpStatus.TOO_MANY_REQUESTS);
    }

    if (!this.signature.verify(req.rawBody, signature)) {
      logger.warn({
        msg: 'webhook rejected',
        channel: connector.channel,
        reason: this.signature.isConfigured
          ? 'invalid or missing x-hub-signature-256'
          : 'WHATSAPP_APP_SECRET not configured',
      });
      throw new ForbiddenWebhookError();
    }

    // accountRef is unique per tenant; it is only a limiter key, not a trust decision.
    const accountRef = extractAccountRef(req.body);
    if (accountRef) {
      const tenant = await this.rateLimit.check(
        `webhook:tenant:${connector.channel}:${accountRef}`,
        this.env.WEBHOOK_RATE_LIMIT_PER_TENANT,
        this.env.WEBHOOK_RATE_LIMIT_WINDOW_MS,
      );
      if (!tenant.ok) {
        logger.warn({ msg: 'webhook rejected', channel: connector.channel, reason: 'rate_limited', scope: 'tenant' });
        throw new HttpException('rate limited', HttpStatus.TOO_MANY_REQUESTS);
      }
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
