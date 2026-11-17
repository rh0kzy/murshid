import { Injectable } from '@nestjs/common';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 4 — sentiment (urgency / frustration detection feeding handoff).
 * Pass-through stub: the pipeline continues while sentiment is not implemented.
 */
@Injectable()
export class SentimentStep implements PipelineStep {
  readonly name = 'sentiment';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/sentiment): classify sentiment; a strongly negative or
    // urgent message should bias toward handoff. Store on the message row.
  }
}
