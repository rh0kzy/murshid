import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { safeMessageRef } from '../../common/pii';
import { KnowledgeService } from '../../knowledge/knowledge.service';
import type { RetrievalFilters } from '../../knowledge/retrieval.types';
import { parsePrice } from '../../common/text/normalize';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 5 — retrieval: embed the (transcribed) text and hybrid-search the
 * tenant's knowledge base (structured filters first, then vector similarity
 * over listings and FAQ chunks). Strictly tenant-scoped.
 *
 * Retrieval/embedding failures NEVER crash the pipeline: KnowledgeService
 * returns { unavailable: true } and the context is flagged so the reply step
 * can hand off to a human instead of guessing.
 */
@Injectable()
export class RetrievalStep implements PipelineStep {
  readonly name = 'retrieval';

  constructor(private readonly knowledge: KnowledgeService) {}

  async execute(context: PipelineContext): Promise<void> {
    const query = context.event.text;
    if (!query) {
      // Voice notes before transcription carry no text — nothing to retrieve.
      logger.info({
        msg: 'retrieval skipped: no query text',
        messageRef: safeMessageRef(context.event.providerMessageId),
      });
      return;
    }

    const result = await this.knowledge.retrieve({
      tenantId: context.tenantId,
      query,
      filters: extractFilters(query),
    });

    if (result.unavailable) {
      context.retrievalUnavailable = true;
      logger.warn({
        msg: 'retrieval unavailable, pipeline will hand off',
        conversationId: context.conversationId,
        reason: result.unavailableReason,
      });
      return;
    }

    context.retrievedListings = result.listings.map((hit) => ({
      listingId: hit.listingId,
      reference: hit.reference,
      title: hit.title,
      score: hit.score,
    }));
    context.retrievedFaqs = result.faqs.map((hit) => ({
      chunkId: hit.chunkId,
      title: hit.title,
      score: hit.score,
    }));
    context.confidenceSignal = result.confidence;
    logger.info({
      msg: 'retrieval done',
      conversationId: context.conversationId,
      listings: result.listings.length,
      faqs: result.faqs.length,
      confidence: result.confidence,
      topScore: result.topScore,
    });
  }
}

/**
 * Lightweight structured filters straight from the query text. Price comes
 * from the shared number parser; TODO(pipeline/filters): more robust
 * extraction (bedrooms "غرفتين"/"2BR", purpose buy/rent verbs) — for now the
 * pipeline can pass explicit filters once that logic exists.
 */
export function extractFilters(query: string): RetrievalFilters {
  const price = parsePrice(query);
  return price ? { priceMax: price } : {};
}
