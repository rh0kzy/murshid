import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 5 — retrieval: embed the (transcribed) text and similarity-search the
 * tenant's listings knowledge base. Strictly tenant-scoped.
 */
@Injectable()
export class RetrievalStep implements PipelineStep {
  readonly name = 'retrieval';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/retrieval): llmProvider.embed(text) then
    // knowledgeService.searchSimilar(tenantId, embedding, limit).
    // Write token usage via the usage module (embedding tokens).
    throw new NotImplementedError('RetrievalStep');
  }
}
