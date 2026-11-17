import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 2 — language detection (ar / en / fr, tenant's configured languages).
 */
@Injectable()
export class LanguageDetectionStep implements PipelineStep {
  readonly name = 'language-detection';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/language): detect the message language and store it on
    // the message row. Constrain to the tenant's configured languages.
    throw new NotImplementedError('LanguageDetectionStep');
  }
}
