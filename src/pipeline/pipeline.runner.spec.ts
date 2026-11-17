import { runPipelineSteps } from './pipeline.runner';
import type { PipelineContext, PipelineStep } from './pipeline-step.interface';
import type { InboundMessageJob } from './inbound-message.job';
import { NotImplementedError } from '../common/not-implemented.error';

function makeContext(): PipelineContext {
  const job: InboundMessageJob = {
    tenantId: 'tenant-1',
    channel: 'whatsapp',
    accountRef: 'wa-demo',
    providerMessageId: 'wamid-1',
    senderRef: 'sender-1',
    rawPayload: {},
    receivedAt: new Date().toISOString(),
  };
  return { job, tenantId: job.tenantId ?? undefined };
}

function fakeStep(
  name: string,
  impl: (ctx: PipelineContext) => Promise<void> = async () => undefined,
): PipelineStep {
  return { name, execute: impl };
}

describe('runPipelineSteps', () => {
  it('executes steps in the given order', async () => {
    const order: string[] = [];
    const steps = ['a', 'b', 'c'].map((n) => fakeStep(n, async () => void order.push(n)));

    await runPipelineSteps(steps, makeContext());

    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('stops gracefully at a NotImplementedError (skeleton step)', async () => {
    const order: string[] = [];
    await runPipelineSteps(
      [
        fakeStep('works', async () => void order.push('works')),
        fakeStep('skeleton', async () => {
          throw new NotImplementedError('skeleton');
        }),
        fakeStep('after', async () => void order.push('after')),
      ],
      makeContext(),
    );

    expect(order).toEqual(['works']);
  });

  it('propagates real errors for BullMQ retry handling', async () => {
    await expect(
      runPipelineSteps(
        [
          fakeStep('broken', async () => {
            throw new Error('db down');
          }),
        ],
        makeContext(),
      ),
    ).rejects.toThrow('db down');
  });
});
