import { Prisma } from '@prisma/client';
import { ConversationsService } from './conversations.service';
import type { PrismaService } from '../common/prisma.service';

/**
 * Unit tests for dedupe/status logic with a stubbed Prisma client — no DB
 * needed. The real unique constraint is exercised by integration (compose).
 */

function p2002Error(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(
    'Unique constraint failed on the fields: (`provider_message_id`)',
    { code: 'P2002', clientVersion: 'test' },
  );
}

interface PrismaStub {
  conversation: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  message: {
    findUnique: jest.Mock;
    create: jest.Mock;
    updateMany: jest.Mock;
  };
}

function prismaStub(): PrismaStub {
  return {
    conversation: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    message: {
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
  };
}

function makeService(stub: PrismaStub): ConversationsService {
  return new ConversationsService(stub as unknown as PrismaService);
}

describe('ConversationsService dedupe (repeated wamid)', () => {
  const existingRow = {
    id: 'm-1',
    conversationId: 'c-1',
    tenantId: 't-1',
    direction: 'inbound',
    channel: 'whatsapp',
    type: 'text',
    providerMessageId: 'wamid.dup',
    language: null,
    sentiment: null,
    body: 'hello',
    mediaId: null,
    mediaMimeType: null,
    rawPayloadRef: null,
    deliveryStatus: null,
    failureReason: null,
    createdAt: new Date(),
  };

  it('returns the EXISTING row when the unique constraint fires (webhook retry)', async () => {
    const stub = prismaStub();
    stub.conversation.findFirst.mockResolvedValue({ id: 'c-1' });
    stub.message.create.mockRejectedValue(p2002Error());
    stub.message.findUnique.mockResolvedValue(existingRow);

    const result = await makeService(stub).appendMessage('t-1', 'c-1', {
      direction: 'inbound',
      channel: 'whatsapp',
      type: 'text',
      providerMessageId: 'wamid.dup',
      body: 'hello',
    });
    expect(result.wasCreated).toBe(false);
    expect(result.message.id).toBe('m-1');
  });

  it('creates the message and re-arms the 24h window when the wamid is new', async () => {
    const stub = prismaStub();
    stub.conversation.findFirst.mockResolvedValue({ id: 'c-1' });
    stub.message.create.mockResolvedValue(existingRow);
    stub.conversation.update.mockResolvedValue({});

    const result = await makeService(stub).appendMessage('t-1', 'c-1', {
      direction: 'inbound',
      channel: 'whatsapp',
      type: 'text',
      providerMessageId: 'wamid.new',
      body: 'hello',
    });
    expect(result.wasCreated).toBe(true);
    expect(stub.conversation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c-1' },
        data: expect.objectContaining({ lastInboundAt: expect.any(Date) }),
      }),
    );
  });

  it('refuses to touch another tenant conversation', async () => {
    const stub = prismaStub();
    stub.conversation.findFirst.mockResolvedValue(null);

    await expect(
      makeService(stub).appendMessage('t-other', 'c-1', {
        direction: 'inbound',
        channel: 'whatsapp',
        type: 'text',
        providerMessageId: 'wamid.x',
      }),
    ).rejects.toThrow(/not found for tenant/);
  });
});

describe('ConversationsService outbound status tracking', () => {
  it('updates delivery status tenant-scoped and reports unknown messages', async () => {
    const stub = prismaStub();
    stub.message.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const service = makeService(stub);

    const applied = await service.updateOutboundStatus('t-1', 'wamid.mock-1', 'read');
    expect(applied).toBe(true);
    expect(stub.message.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't-1', providerMessageId: 'wamid.mock-1' },
      data: { deliveryStatus: 'read', failureReason: undefined },
    });

    const unknown = await service.updateOutboundStatus('t-1', 'wamid.unknown', 'read');
    expect(unknown).toBe(false);
  });

  it('resolves the tenant for status routing by outbound provider id', async () => {
    const stub = prismaStub();
    stub.message.findUnique
      .mockResolvedValueOnce({ tenantId: 't-9' })
      .mockResolvedValueOnce(null);
    const service = makeService(stub);

    await expect(service.resolveTenantByOutboundProviderId('wamid.mock-1')).resolves.toEqual({
      tenantId: 't-9',
    });
    await expect(service.resolveTenantByOutboundProviderId('wamid.none')).resolves.toBeNull();
  });
});
