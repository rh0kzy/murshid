import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 1 — dedupe. Check messages by provider_message_id (unique index)
 * and short-circuit duplicates before any LLM or retrieval cost.
 */
@Injectable()
export class DedupeStep implements PipelineStep {
  readonly name = 'dedupe';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/dedupe): insert-or-check messages.provider_message_id;
    // if the row already exists, mark the context as duplicate and skip
    // the remaining steps. TODO(conversations): create conversation + message row.
    throw new NotImplementedError('DedupeStep');
  }
}
