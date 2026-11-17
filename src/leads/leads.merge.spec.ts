import { LeadsService } from './leads.service';

function mockPrisma(existing: Record<string, unknown> | null = null) {
  const lead = {
    findUnique: jest.fn().mockResolvedValue(existing),
    create: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'lead-1', createdAt: new Date(), updatedAt: new Date(), ...existing, ...data,
      budgetMin: data['budgetMin'] ?? existing?.['budgetMin'],
      budgetMax: data['budgetMax'] ?? existing?.['budgetMax'],
    })),
    update: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'lead-1', createdAt: new Date(), updatedAt: new Date(), ...existing, ...data,
      budgetMin: data['budgetMin'] ?? existing?.['budgetMin'],
      budgetMax: data['budgetMax'] ?? existing?.['budgetMax'],
    })),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  return { lead, leadNote: { create: jest.fn() } } as unknown as ConstructorParameters<typeof LeadsService>[0] & { lead: typeof lead };
}

describe('LeadsService merge (never overwrite known with empty)', () => {
  it('creates lead and computes score/reasons', async () => {
    const prisma = mockPrisma(null);
    const svc = new LeadsService(prisma);
    const res = await svc.upsert('t1', {
      channelContactRef: '+971500000001',
      phone: '+971500000001',
      intent: 'buy',
      area: 'Marina',
      budgetMax: 2000000,
      signals: {},
    } as never);
    expect(prisma.lead.create).toHaveBeenCalled();
    expect(res.lead.score).toBeDefined();
    expect(Array.isArray(res.lead.scoreReasons)).toBe(true);
  });

  it('does not overwrite known values with empty/null on merge', async () => {
    const existing = {
      id: 'lead-1', tenantId: 't1', phone: '+971500000001',
      intent: 'buy', area: 'Dubai Marina', budgetMax: { toNumber: () => 3000000 }, currency: 'AED',
      bedrooms: 2, propertyType: 'apartment', timeline: 'this month', name: 'Ali',
      score: 'warm', scoreReasons: ['budget_given'], status: 'new', isInvestor: null, buyerType: null,
      language: 'en', sourceChannel: 'whatsapp', listingOfInterest: 'L-1', conversationId: 'c1',
      budgetMin: null, previousScore: null, scoreUpdatedAt: new Date(), firstContactAt: new Date(), createdAt: new Date(), updatedAt: new Date(), lastAlertAt: null, lastAlertReason: null,
    };
    const prisma = mockPrisma(existing);
    const svc = new LeadsService(prisma);
    await svc.upsert('t1', {
      channelContactRef: '+971500000001',
      phone: '+971500000001',
      intent: null,
      area: '',
      budgetMax: undefined,
      bedrooms: null,
      name: '',
      timeline: null,
      signals: {},
    } as never);
    const update = prisma.lead.update.mock.calls[0][0].data as Record<string, unknown>;
    expect(update['intent']).toBeUndefined();
    expect(update['area']).toBeUndefined();
    expect(update['budgetMax']).toBeUndefined();
    expect(update['bedrooms']).toBeUndefined();
    expect(update['name']).toBeUndefined();
    expect(update['timeline']).toBeUndefined();
  });

  it('fills missing fields and always associates latest conversation', async () => {
    const existing = {
      id: 'lead-1', tenantId: 't1', phone: '+971500000001',
      intent: null, area: null, budgetMax: null, currency: 'AED', bedrooms: null, propertyType: null, timeline: null, name: null,
      score: 'cold', scoreReasons: [], status: 'new', isInvestor: null, buyerType: null,
      language: null, sourceChannel: null, listingOfInterest: null, conversationId: null,
      budgetMin: null, previousScore: null, scoreUpdatedAt: null, firstContactAt: null, createdAt: new Date(), updatedAt: new Date(), lastAlertAt: null, lastAlertReason: null,
    };
    const prisma = mockPrisma(existing);
    const svc = new LeadsService(prisma);
    await svc.upsert('t1', {
      channelContactRef: '+971500000001',
      conversationId: 'c-new',
      intent: 'rent',
      area: 'JVC',
      signals: {},
    } as never);
    const update = prisma.lead.update.mock.calls[0][0].data as Record<string, unknown>;
    expect(update['intent']).toBe('rent');
    expect(update['area']).toBe('JVC');
    expect(update['conversationId']).toBe('c-new');
  });
});
