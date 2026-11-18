import {
  buildDeadLetterJob,
  closeWorkerGracefully,
  isFinalAttempt,
  MAX_JOB_ATTEMPTS,
} from './queue-reliability';

describe('queue reliability helpers', () => {
  it('bounds retries to a small fixed number', () => {
    expect(MAX_JOB_ATTEMPTS).toBe(3);
  });

  it('detects the final attempt so only then is a job dead-lettered', () => {
    expect(isFinalAttempt({ attemptsMade: 1, opts: { attempts: 3 } } as never)).toBe(false);
    expect(isFinalAttempt({ attemptsMade: 3, opts: { attempts: 3 } } as never)).toBe(true);
  });

  it('builds a dead-letter record without the full webhook payload', () => {
    const job = {
      id: '42',
      data: { channel: 'whatsapp', receivedAt: '2026-11-19T00:00:00Z' },
      attemptsMade: 3,
    };
    const record = buildDeadLetterJob('inbound', job as never, new Error('boom'));
    expect(record.source).toBe('inbound');
    expect(record.jobId).toBe('42');
    expect(record.failedReason).toBe('boom');
    expect(record.attemptsMade).toBe(3);
    expect('data' in record).toBe(false); // no message payload/PII in the DLQ record
  });

  it('waits for in-flight jobs before resolving shutdown', async () => {
    let done = false;
    const worker = {
      close: jest.fn().mockImplementation(async () => {
        await Promise.resolve();
        done = true;
      }),
    };
    await closeWorkerGracefully(worker as never, 5_000);
    expect(done).toBe(true);
    expect(worker.close).toHaveBeenCalledWith();
  });
});
