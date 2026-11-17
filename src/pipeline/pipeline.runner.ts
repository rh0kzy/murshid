import { logger } from '../common/logger';
import { NotImplementedError } from '../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from './pipeline-step.interface';

/**
 * Runs the ordered pipeline steps against one context.
 * - A context flagged `duplicate` (dedupe step) skips all remaining steps:
 *   Meta retries webhooks, duplicates must be harmless.
 * - Skeleton steps (NotImplementedError) log and pass through until their
 *   logic is implemented; the pipeline never hard-stops on them.
 * - Real errors propagate so BullMQ retry/attempts logic applies.
 */
export async function runPipelineSteps(
  steps: readonly PipelineStep[],
  context: PipelineContext,
): Promise<void> {
  for (const step of steps) {
    if (context.duplicate) {
      logger.debug({ msg: 'pipeline step skipped (duplicate)', step: step.name });
      continue;
    }
    try {
      await step.execute(context);
    } catch (error) {
      if (error instanceof NotImplementedError) {
        logger.warn({
          msg: 'pipeline step is a skeleton, skipping',
          step: step.name,
          reason: error.message,
        });
        continue;
      }
      // Real failures bubble up so BullMQ retries/attempts apply.
      throw error;
    }
  }
}
