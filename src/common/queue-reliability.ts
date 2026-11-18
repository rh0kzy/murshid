import { logger } from './logger';

/** Hard cap on BullMQ attempts for every queue (no unbounded retry storms). */
export const MAX_JOB_ATTEMPTS = 3;

export interface DeadLetterRecord {
  source: string;
  queueName: string;
  jobId?: string;
  name?: string;
  attemptsMade: number;
  failedReason: string;
  failedAt: string;
}

/** True only on the last allowed attempt — dead-letter once, not per retry. */
export function isFinalAttempt(job: { attemptsMade?: number; opts?: { attempts?: number } }): boolean {
  return (job.attemptsMade ?? 0) >= (job.opts?.attempts ?? 1);
}

/**
 * Metadata only: message payloads contain PII and must never be copied into a
 * dead-letter queue or its logs.
 */
export function buildDeadLetterJob(
  source: string,
  job: { id?: string; name?: string; attemptsMade?: number },
  error: Error,
): DeadLetterRecord {
  return {
    source,
    queueName: source,
    jobId: job.id,
    name: job.name,
    attemptsMade: job.attemptsMade ?? 0,
    failedReason: error.message.slice(0, 300),
    failedAt: new Date().toISOString(),
  };
}

/** Close a worker without force-stopping in-flight jobs, with a safety bound. */
export async function closeWorkerGracefully(
  worker: { close: () => Promise<void> },
  timeoutMs = 30_000,
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      worker.close(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('worker shutdown timed out')), timeoutMs);
      }),
    ]);
  } catch (error) {
    logger.warn({ msg: 'worker shutdown did not finish cleanly', reason: String((error as Error).message) });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
