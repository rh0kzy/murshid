import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../common/not-implemented.error';
import { PrismaService } from '../common/prisma.service';
import { LlmFactory } from '../llm/llm.factory';
import type {
  KnowledgeMatch,
  KnowledgeService as KnowledgeServiceInterface,
} from './knowledge.service.interface';

/**
 * Skeleton. Both methods throw NotImplementedError until the LLM embedding
 * call is implemented; the raw SQL shapes live in the interface comments.
 */
@Injectable()
export class KnowledgeService implements KnowledgeServiceInterface {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmFactory,
  ) {}

  async embedListing(_tenantId: string, _listingId: string, _text: string): Promise<void> {
    // TODO(knowledge): embed with this.llm.create().embed(text, EMBEDDING_MODEL),
    // then $queryRaw UPDATE (see interface comment). Log usage via UsageService.
    void this.prisma;
    throw new NotImplementedError('KnowledgeService.embedListing');
  }

  async searchSimilar(
    _tenantId: string,
    _queryEmbedding: number[],
    _limit: number,
  ): Promise<KnowledgeMatch[]> {
    // TODO(knowledge): $queryRaw SELECT with embedding <=> (see interface comment).
    throw new NotImplementedError('KnowledgeService.searchSimilar');
  }
}
