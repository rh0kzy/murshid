import type { Message } from '@prisma/client';
import type { Env } from '../config/env.schema';
import type { PrismaService } from '../common/prisma.service';
import type { ConversationsService } from '../conversations/conversations.service';
import type { PipelineOrchestrator } from '../pipeline/pipeline.orchestrator';
import type { TenantsService } from '../tenants/tenants.service';
import type { ReplyTurnJob } from './reply-turn.job';
import type { ReplyTurnProducer } from './reply-turn.producer';
import { ReplyTurnConsumer, debounceRemainingMs } from './reply-turn.consumer';

const env = { REDIS_URL: 'redis://localhost:6399', NODE_ENV: 'test' } as Env;

function message(createdAt: Date): Message {
  return {
    id: 'm1',
    tenantId: 'tenant-1',
    conversationId: 'conv-1',
    direction: 'inbound',
    channel: 'whatsapp',
    type: 'text',
    providerMessageId: 'wamid-1',
    language: null,
    sentiment: null,
    body: 'How much is the 2BR?',
    mediaId: null,
    mediaMimeType: null,
    rawPayloadRef: null,
    deliveryStatus: null,
    failureReason: null,
    replyTurnAt: createdAt,
    replyTurnId: 'turn-1',
    createdAt,
  };
}

const job: ReplyTurnJob = {
  tenantId: 'tenant-1',
  conversationId: 'conv-1',
  channel: 'whatsapp',
  accountRef: 'PNID-1',
  senderRef: '971501234567',
  latestMessageId: 'm1',
};

interface Fakes {
  prisma: {
    message: { findFirst: jest.Mock; count: jest.Mock };
    $transaction: jest.Mock;
  };
  tx: {
    $queryRaw: jest.Mock;
    message: { updateMany: jest.Mock; findMany: jest.Mock };
  };
  tenants: { getReplySettings: jest.Mock };
  conversations: { getState: jest.Mock };
  pipeline: { process: jest.Mock };
  producer: { schedule: jest.Mock };
}

function makeConsumer(fakes: Fakes): ReplyTurnConsumer {
  return new ReplyTurnConsumer(
    undefined as never,
    env,
    fakes.prisma as unknown as PrismaService,
    fakes.tenants as unknown as TenantsService,
    fakes.conversations as unknown as ConversationsService,
    fakes.pipeline as unknown as PipelineOrchestrator,
    fakes.producer as unknown as ReplyTurnProducer,
  );
}

function baseFakes(now = Date.now()): Fakes {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]),
    message: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([message(new Date(now - 5_000))]),
    },
  };
  const prisma = {
    message: {
      findFirst: jest.fn().mockResolvedValue({ id: 'm1', createdAt: new Date(now - 5_000) }),
      count: jest.fn().mockResolvedValue(0),
    },
    $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
  };
  return {
    prisma,
    tx,
    tenants: {
      getReplySettings: jest.fn().mockResolvedValue({
        id: 'tenant-1',
        replyConfig: { debounceMs: 3_000 },
      }),
    },
    conversations: {
      getState: jest
        .fn()
        .mockResolvedValue({ id: 'conv-1', tenantId: 'tenant-1', status: 'open' }),
    },
    pipeline: { process: jest.fn().mockResolvedValue(undefined) },
    producer: { schedule: jest.fn().mockResolvedValue('job-1') },
  };
}

describe('debounceRemainingMs', () => {
  it('returns the time left in the debounce window', () => {
    const now = new Date('2026-01-01T00:00:10.000Z');
    expect(debounceRemainingMs(new Date('2026-01-01T00:00:08.000Z'), 3_000, now)).toBe(1_000);
  });

  it('returns 0 once the window elapsed (or debounce is disabled)', () => {
    const now = new Date('2026-01-01T00:00:10.000Z');
    expect(debounceRemainingMs(new Date('2026-01-01T00:00:00.000Z'), 3_000, now)).toBe(0);
    expect(debounceRemainingMs(new Date('2026-01-01T00:00:10.000Z'), 0, now)).toBe(0);
  });
});

describe('ReplyTurnConsumer.processTurn', () => {
  it('re-schedules instead of replying while the debounce window is open', async () => {
    const now = Date.now();
    const fakes = baseFakes(now);
    fakes.prisma.message.findFirst.mockResolvedValue({ id: 'm1', createdAt: new Date(now - 1_000) });

    await makeConsumer(fakes).processTurn(job, 'turn-1');

    expect(fakes.producer.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ round: 1, latestMessageId: 'm1' }),
      expect.any(Number),
    );
    expect(fakes.pipeline.process).not.toHaveBeenCalled();
  });

  it('claims the burst and runs the pipeline once with all messages', async () => {
    const fakes = baseFakes();
    fakes.tx.message.findMany.mockResolvedValue([
      message(new Date(Date.now() - 6_000)),
      { ...message(new Date(Date.now() - 5_000)), id: 'm2', body: 'And a 3BR?' },
    ]);

    await makeConsumer(fakes).processTurn(job, 'turn-1');

    expect(fakes.pipeline.process).toHaveBeenCalledTimes(1);
    const context = fakes.pipeline.process.mock.calls[0]![0];
    expect(context.messages).toHaveLength(2);
    expect(context.event.text).toBe('How much is the 2BR?\nAnd a 3BR?');
    expect(context.conversationId).toBe('conv-1');
    expect(fakes.tx.message.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ replyTurnAt: null, direction: 'inbound' }),
        data: expect.objectContaining({ replyTurnId: 'turn-1' }),
      }),
    );
  });

  it('reschedules when another worker holds the advisory lock', async () => {
    const fakes = baseFakes();
    fakes.tx.$queryRaw.mockResolvedValue([{ locked: false }]);

    await makeConsumer(fakes).processTurn(job, 'turn-1');

    expect(fakes.pipeline.process).not.toHaveBeenCalled();
    expect(fakes.producer.schedule).toHaveBeenCalled();
  });

  it('drops a turn when there is nothing pending and nothing owned', async () => {
    const fakes = baseFakes();
    fakes.prisma.message.findFirst.mockResolvedValue(null);
    fakes.prisma.message.count.mockResolvedValue(0);

    await makeConsumer(fakes).processTurn(job, 'turn-1');

    expect(fakes.prisma.$transaction).not.toHaveBeenCalled();
    expect(fakes.pipeline.process).not.toHaveBeenCalled();
  });

  it('schedules a follow-up turn for messages that arrived during processing', async () => {
    const fakes = baseFakes();
    fakes.prisma.message.count.mockResolvedValue(2);

    await makeConsumer(fakes).processTurn(job, 'turn-1');

    expect(fakes.pipeline.process).toHaveBeenCalledTimes(1);
    expect(fakes.producer.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ round: 1 }),
      3_000,
    );
  });
});
