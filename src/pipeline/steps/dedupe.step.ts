import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { logger } from '../../common/logger';
import { safeMessageRef } from '../../common/pii';
import { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 1 — dedupe. Defensive re-check on the provider message id (unique
 * index). The consumer already dedupes at persistence time; this guard also
 * covers replayed/failed-and-retried BullMQ jobs. Meta retries webhooks, so
 * duplicates must be harmless.
 */
@Injectable()
export class DedupeStep implements PipelineStep {
  readonly name = 'dedupe';

  constructor(private readonly prisma: PrismaService) {}

  async execute(context: PipelineContext): Promise<void> {
    const wamid = context.event.providerMessageId;
    const existing = await this.prisma.message.findUnique({
      where: { providerMessageId: wamid },
      select: { id: true },
    });
    if (existing && existing.id !== context.messageId) {
      logger.info({
        msg: 'duplicate inbound message, skipping pipeline',
        messageRef: safeMessageRef(wamid),
      });
      context.duplicate = true;
    }
  }
}
