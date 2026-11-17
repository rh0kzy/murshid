import { runPipelineSteps } from './pipeline.runner';
import { PipelineContext, PipelineStep } from './pipeline-step.interface';
import type { InboundEvent } from '../channels/channel-connector.interface';
import { NotImplementedError } from '../common/not-implemented.error';

function makeContext(): PipelineContext {
  const event: InboundEvent = {
    channel: 'whatsapp',
    accountRef: 'PNID-1',
    providerMessageId: 'wamid-1',
    senderRef: '971501234567',
    type: 'text',
    text: 'hello',
    raw: {},
    receivedAt: new Date().toISOString(),
  };
  return {
    tenantId: 'tenant-1',
    conversationId: 'conv-1',
    messageId: 'msg-1',
    event,
  };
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
    const steps = ['a', 'b', 'c'].map((n) =>
      fakeStep(n, async () => void order.push(n)),
    );

    await runPipelineSteps(steps, makeContext());

    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('skips remaining steps when the dedupe step flags a duplicate', async () => {
    const order: string[] = [];
    await runPipelineSteps(
      [
        fakeStep('dedupe', async (ctx) => {
          ctx.duplicate = true;
        }),
        fakeStep('language', async () => void order.push('language')),
        fakeStep('reply', async () => void order.push('reply')),
      ],
      makeContext(),
    );

    expect(order).toEqual([]);
  });

  it('skeleton steps (NotImplementedError) are logged and passed through', async () => {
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

    expect(order).toEqual(['works', 'after']);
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
