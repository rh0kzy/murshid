import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseFilters,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { logger } from '../common/logger';
import { correlation } from '../common/correlation';
import { ChannelRegistry } from '../channels/channel.registry';
import type { ChannelName } from '../channels/channel-connector.interface';
import { InboundQueueProducer } from '../queue/inbound-queue.producer';
import type { InboundMessageJob } from '../pipeline/inbound-message.job';
import { ForbiddenWebhookError } from './webhook-verification.error';
import { WebhookExceptionFilter } from './webhook-exception.filter';

/**
 * Channel webhooks. Contract: acknowledge immediately (HTTP 200), never do
 * heavy processing in the request path — the raw payload is pushed to the
 * `inbound` queue and parsing/resolution happens in the worker.
 *
 * Known channels are the Meta family for now; unknown channel names return
 * 404 so typo'd integrations are obvious in logs.
 */
@UseFilters(WebhookExceptionFilter)
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly channels: ChannelRegistry,
    private readonly producer: InboundQueueProducer,
  ) {}

  /** Meta-style verification (hub.mode / hub.verify_token / hub.challenge). */
  @Get(':channel')
  verify(
    @Param('channel') channel: string,
    @Query() query: Record<string, string>,
  ): { challenge?: string } {
    const connector = this.channels.get(channel as ChannelName);
    const result = connector.verifyWebhook(query);
    if (result.ok) return { challenge: result.challenge };
    // Deliberately 401-shaped via exception: verification failed.
    throw new ForbiddenWebhookError();
  }

  /**
   * Receive endpoint: validate the envelope, enqueue, ack. Tenant resolution
   * by (channel, accountRef) is TODO(webhooks) — until the channel
   * connectors parse payloads, tenantId stays null in the job.
   */
  @Post(':channel')
  @HttpCode(HttpStatus.OK)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Param('channel') channel: string,
    @Body() body: Record<string, unknown>,
  ): Promise<{ received: boolean }> {
    const connector = this.channels.get(channel as ChannelName);

    // TODO(webhooks): signature verification (X-Hub-Signature-256) with the
    // tenant's app secret BEFORE accepting the payload.
    // TODO(webhooks): connector.parseInbound(body) → resolve tenant by
    // accountRef via TenantsService, and enqueue one job per event.

    const job: InboundMessageJob = {
      tenantId: null,
      channel: connector.channel,
      accountRef: 'unknown', // TODO(webhooks): extract from parsed payload.
      providerMessageId: crypto.randomUUID(), // TODO(webhooks): real provider id.
      senderRef: 'unknown',
      rawPayload: body ?? {},
      receivedAt: new Date().toISOString(),
    };

    const jobId = await this.producer.enqueueInboundMessage(job);
    logger.info({
      msg: 'webhook enqueued',
      channel: connector.channel,
      jobId,
      contentType: req.headers['content-type'],
    });
    correlation.patch({ tenantId: job.tenantId ?? undefined });
    return { received: true };
  }
}
