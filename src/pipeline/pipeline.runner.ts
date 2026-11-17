import { logger } from '../common/logger';
import { NotImplementedError } from '../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from './pipeline-step.interface';

/**
 * Runs the ordered pipeline steps against one context.
 * - Skeleton steps (NotImplementedError) stop the run gracefully: the queue
 *   job succeeds and the message waits for the step to be implemented.
 * - Real errors propagate so BullMQ retry/attempts logic applies.
 */
export async function runPipelineSteps(
  steps: readonly PipelineStep[],
  context: PipelineContext,
): Promise<void> {
  logger.info({
    msg: 'pipeline start',
    stepCount: steps.length,
    channel: context.job.channel,
  });

  for (const step of steps) {
    try {
      await step.execute(context);
      logger.debug({ msg: 'pipeline step done', step: step.name });
    } catch (error) {
      if (error instanceof NotImplementedError) {
        logger.warn({
          msg: 'pipeline stopped at unimplemented step',
          step: step.name,
          reason: error.message,
        });
        return;
      }
      throw error;
    }
  }

  logger.info({ msg: 'pipeline done' });
}
