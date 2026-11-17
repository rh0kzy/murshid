import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 4 — sentiment (urgency / frustration detection feeding handoff).
 */
@Injectable()
export class SentimentStep implements PipelineStep {
  readonly name = 'sentiment';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/sentiment): classify sentiment; a strongly negative or
    // urgent message should bias toward handoff. Store on the message row.
    throw new NotImplementedError('SentimentStep');
  }
}
