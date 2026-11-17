import { InboundQueueConsumer } from './inbound-queue.consumer';
import type { ChannelConnector } from '../channels/channel-connector.interface';
import type { Env } from '../config/env.schema';

/**
 * Consumer behaviour tests with fakes (no Redis/DB): unknown phone_number_id
 * drops safely, statuses update the right tenant, valid messages run the
 * pipeline once.
 */

const ENV = {
  REDIS_URL: 'redis://localhost:6399',
  NODE_ENV: 'test',
} as Env;

function textPayload(phoneNumberId: string): Record<string, unknown> {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: phoneNumberId },
              messages: [
                {
                  from: '971501234567',
                  id: 'wamid.consumer-1',
                  type: 'text',
                  text: { body: 'hello' },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

interface FakeConnector {
  parseInbound: jest.Mock;
  markAsRead: jest.Mock;
}

interface FakeConversations {
  findOrCreateByContact: jest.Mock;
  appendMessage: jest.Mock;
  appendOutboundMessage: jest.Mock;
  getFreeFormWindow: jest.Mock;
  updateOutboundStatus: jest.Mock;
  resolveTenantByOutboundProviderId: jest.Mock;
}

interface Fakes {
  connector: FakeConnector;
  tenants: { findByChannelAccountRef: jest.Mock; getReplySettings: jest.Mock };
  conversations: FakeConversations;
  usage: { record: jest.Mock };
  turns: { schedule: jest.Mock };
}

function makeConsumer(fakes: Fakes, env = ENV): InboundQueueConsumer {
  const channels = { get: () => fakes.connector as unknown as ChannelConnector };
  const prisma = { tenant: { findUnique: jest.fn().mockResolvedValue(null) }, handoff: { findFirst: jest.fn(), update: jest.fn() } };
  return new InboundQueueConsumer(
    undefined as never,
    env,
    channels as never,
    fakes.tenants as never,
    fakes.conversations as never,
    fakes.usage as never,
    fakes.turns as never,
    prisma as never,
  );
}

const parseOk: ChannelConnector['parseInbound'] = (payload) => ({
  messages: [
    {
      channel: 'whatsapp',
      accountRef: (payload as { entry: unknown[] }).entry ? 'PNID' : 'PNID',
      providerMessageId: 'wamid.consumer-1',
      senderRef: '971501234567',
      type: 'text',
      text: 'hello',
      raw: {},
      receivedAt: new Date().toISOString(),
    },
  ],
  statuses: [],
});

function baseFakes(): Fakes {
  return {
    connector: {
      parseInbound: jest.fn(parseOk),
      markAsRead: jest.fn().mockResolvedValue(undefined),
    },
    tenants: {
      findByChannelAccountRef: jest
        .fn()
        .mockResolvedValue({ id: 't-1', slug: 's', name: 'T', languages: ['ar', 'en'], timezone: 'UTC' }),
      getReplySettings: jest.fn().mockResolvedValue({
        id: 't-1',
        replyConfig: { debounceMs: 3000 },
      }),
    },
    conversations: {
      findOrCreateByContact: jest
        .fn()
        .mockResolvedValue({ conversation: { id: 'c-1' }, createdConversation: true }),
      appendMessage: jest
        .fn()
        .mockResolvedValue({ message: { id: 'm-1' }, wasCreated: true, createdConversation: false }),
      appendOutboundMessage: jest.fn().mockResolvedValue({ id: 'm-2' }),
      getFreeFormWindow: jest.fn().mockResolvedValue({ allowed: true, lastInboundAt: new Date() }),
      updateOutboundStatus: jest.fn().mockResolvedValue(true),
      resolveTenantByOutboundProviderId: jest.fn().mockResolvedValue({ tenantId: 't-1' }),
    },
    usage: { record: jest.fn().mockResolvedValue(undefined) },
    turns: { schedule: jest.fn().mockResolvedValue('job-1') },
  };
}

describe('InboundQueueConsumer.processEnvelope', () => {
  it('persists the message and schedules one debounced reply turn', async () => {
    const fakes = baseFakes();
    const consumer = makeConsumer(fakes);

    await consumer.processEnvelope({
      channel: 'whatsapp',
      rawPayload: textPayload('PNID'),
      receivedAt: new Date().toISOString(),
    });

    expect(fakes.conversations.appendMessage).toHaveBeenCalledWith(
      't-1',
      'c-1',
      expect.objectContaining({ providerMessageId: 'wamid.consumer-1', direction: 'inbound' }),
    );
    expect(fakes.turns.schedule).toHaveBeenCalledTimes(1);
    expect(fakes.turns.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't-1',
        conversationId: 'c-1',
        latestMessageId: 'm-1',
      }),
      3000,
    );
    expect(fakes.usage.record).toHaveBeenCalledWith(
      't-1',
      expect.objectContaining({ kind: 'message' }),
    );
    expect(fakes.connector.markAsRead).toHaveBeenCalledWith(
      expect.objectContaining({ providerMessageId: 'wamid.consumer-1' }),
    );
  });

  it('drops messages from an UNKNOWN phone_number_id safely (no persistence, no turn)', async () => {
    const fakes = baseFakes();
    fakes.tenants.findByChannelAccountRef = jest.fn().mockResolvedValue(null);
    const consumer = makeConsumer(fakes);

    await expect(
      consumer.processEnvelope({
        channel: 'whatsapp',
        rawPayload: textPayload('UNKNOWN_PNID'),
        receivedAt: new Date().toISOString(),
      }),
    ).resolves.toBeUndefined();

    expect(fakes.conversations.findOrCreateByContact).not.toHaveBeenCalled();
    expect(fakes.conversations.appendMessage).not.toHaveBeenCalled();
    expect(fakes.turns.schedule).not.toHaveBeenCalled();
    expect(fakes.usage.record).not.toHaveBeenCalled();
  });

  it('absorbs duplicate wamid (webhook retry) without scheduling another turn', async () => {
    const fakes = baseFakes();
    fakes.conversations.appendMessage = jest
      .fn()
      .mockResolvedValue({
        message: { id: 'm-1' },
        wasCreated: false,
        createdConversation: false,
      });
    const consumer = makeConsumer(fakes);

    await consumer.processEnvelope({
      channel: 'whatsapp',
      rawPayload: textPayload('PNID'),
      receivedAt: new Date().toISOString(),
    });

    expect(fakes.turns.schedule).not.toHaveBeenCalled();
    expect(fakes.usage.record).not.toHaveBeenCalled();
  });

  it('applies status receipts to the outbound message of the resolved tenant', async () => {
    const fakes = baseFakes();
    fakes.connector.parseInbound = jest.fn().mockReturnValue({
      messages: [],
      statuses: [
        {
          channel: 'whatsapp',
          providerMessageId: 'wamid.mock-1',
          status: 'delivered',
          timestamp: '1731946000',
        },
      ],
    });
    const consumer = makeConsumer(fakes);

    await consumer.processEnvelope({
      channel: 'whatsapp',
      rawPayload: textPayload('PNID'),
      receivedAt: new Date().toISOString(),
    });

    expect(fakes.conversations.updateOutboundStatus).toHaveBeenCalledWith(
      't-1',
      'wamid.mock-1',
      'delivered',
      undefined,
    );
    expect(fakes.turns.schedule).not.toHaveBeenCalled();
  });

  it('drops status updates for unknown outbound messages', async () => {
    const fakes = baseFakes();
    fakes.conversations.resolveTenantByOutboundProviderId = jest.fn().mockResolvedValue(null);
    fakes.connector.parseInbound = jest.fn().mockReturnValue({
      messages: [],
      statuses: [
        { channel: 'whatsapp', providerMessageId: 'wamid.unknown', status: 'read' },
      ],
    });
    const consumer = makeConsumer(fakes);

    await expect(
      consumer.processEnvelope({
        channel: 'whatsapp',
        rawPayload: {},
        receivedAt: new Date().toISOString(),
      }),
    ).resolves.toBeUndefined();
    expect(fakes.conversations.updateOutboundStatus).not.toHaveBeenCalled();
  });
});
