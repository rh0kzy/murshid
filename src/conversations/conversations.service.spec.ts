/* eslint-disable @typescript-eslint/no-explicit-any */
import { ConversationsService } from './conversations.service';

describe('ConversationsService dashboard queries', () => {
  const prisma = {
    conversation: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    message: { findMany: jest.fn(), count: jest.fn(), create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
    handoff: { findMany: jest.fn() },
    lead: { findFirst: jest.fn() },
  } as any;
  const svc = new ConversationsService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('counts inbound messages scoped to tenant, conversation and time window', async () => {
    prisma.message.count.mockResolvedValue(7);
    const since = new Date('2026-11-19T00:00:00Z');
    await expect(svc.countInboundSince('t1', 'c1', since)).resolves.toBe(7);
    expect(prisma.message.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', conversationId: 'c1', direction: 'inbound', createdAt: { gte: since } },
    });
  });

  it('lists conversations scoped to tenant with filters and pagination', async () => {
    prisma.conversation.findMany.mockResolvedValue([]);
    prisma.conversation.count.mockResolvedValue(0);
    await svc.list('t1', { status: 'open', channel: 'whatsapp', q: '971', limit: 10, offset: 5 });
    expect(prisma.conversation.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: 't1', status: 'open', channel: 'whatsapp' }),
      take: 10,
      skip: 5,
    }));
    expect(prisma.conversation.count).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: 't1' }) }));
  });

  it('returns null transcript for other/missing tenant conversation', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null);
    const res = await svc.getTranscript('t1', 'c-x');
    expect(prisma.conversation.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c-x', tenantId: 't1' } }));
    expect(res).toBeNull();
  });

  it('builds transcript with decisions derived from stored handoffs and blocked messages', async () => {
    const now = new Date('2026-11-17T10:00:00Z');
    prisma.conversation.findFirst.mockResolvedValue({
      id: 'c1', tenantId: 't1', channel: 'whatsapp', channelContactRef: '9715', language: 'en', status: 'handed_off', summary: null, entities: {}, optOutAt: null, unclearTurns: 0, lastInboundAt: now, createdAt: now, updatedAt: now,
    });
    prisma.message.findMany.mockResolvedValue([
      { id: 'm1', direction: 'inbound', channel: 'whatsapp', type: 'text', language: 'en', sentiment: null, body: 'hi', deliveryStatus: null, failureReason: null, mediaMimeType: null, createdAt: now },
      { id: 'm2', direction: 'outbound', channel: 'whatsapp', type: 'text', language: null, sentiment: null, body: 'blocked', deliveryStatus: 'blocked', failureReason: 'customer_service_window_expired', mediaMimeType: null, createdAt: new Date('2026-11-17T10:01:00Z') },
    ]);
    prisma.handoff.findMany.mockResolvedValue([
      { id: 'h1', reason: 'verifier_mismatch', status: 'open', context: { detail: 'price' }, notifiedAt: null, resolvedAt: null, createdAt: new Date('2026-11-17T10:02:00Z'), leadId: 'l1' },
    ]);
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', score: 'hot', status: 'new', intent: 'buy', area: null, bedrooms: null, budgetMax: null, timeline: null, language: 'en' });
    const res = await svc.getTranscript('t1', 'c1');
    expect(res?.messages).toHaveLength(2);
    expect(res?.decisions.some((d: any) => d.kind === 'blocked_window')).toBe(true);
    expect(res?.decisions.some((d: any) => d.kind === 'handoff' && d.reason === 'verifier_mismatch' && d.verifier?.outcome === 'rejected')).toBe(true);
  });
});
