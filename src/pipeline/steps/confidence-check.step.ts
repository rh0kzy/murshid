import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 6 — confidence check on the draft answer. Below the tenant's
 * threshold (tenant escalation rules) → handoff instead of a guess.
 */
@Injectable()
export class ConfidenceCheckStep implements PipelineStep {
  readonly name = 'confidence-check';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/confidence): score the draft reply; if below the
    // tenant's low_confidence_threshold, route to handoff with reason
    // 'low_confidence'. Threshold comes from tenants config (data, not code).
    throw new NotImplementedError('ConfidenceCheckStep');
  }
}
