import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const canDb = Boolean(process.env['DATABASE_URL']);

(canDb ? describe : describe.skip)('leads & notifications tenant isolation (real DB)', () => {
  const ids = { t1: 't-iso-l1', t2: 't-iso-l2', c1: 'c-iso-l1', c2: 'c-iso-l2', l1: 'lead-iso-1', l2: 'lead-iso-2' };

  beforeAll(async () => {
    await prisma.notification.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.leadNote.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.handoff.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.lead.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.message.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.conversation.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.tenant.deleteMany({ where: { id: { in: [ids.t1, ids.t2] } } });

    for (const [id, slug] of [[ids.t1, 'iso-l1'], [ids.t2, 'iso-l2']] as const) {
      await prisma.tenant.create({ data: { id, slug, name: slug, languages: ['en'], timezone: 'UTC', openingHours: {}, escalation: {} } });
    }
    await prisma.conversation.create({ data: { id: ids.c1, tenantId: ids.t1, channel: 'whatsapp', channelContactRef: '+10000000001' } });
    await prisma.conversation.create({ data: { id: ids.c2, tenantId: ids.t2, channel: 'whatsapp', channelContactRef: '+10000000002' } });
    await prisma.lead.create({ data: { id: ids.l1, tenantId: ids.t1, phone: '+10000000001', conversationId: ids.c1, score: 'hot', status: 'new', currency: 'AED' } });
    await prisma.lead.create({ data: { id: ids.l2, tenantId: ids.t2, phone: '+10000000002', conversationId: ids.c2, score: 'cold', status: 'new', currency: 'AED' } });
    await prisma.notification.create({ data: { tenantId: ids.t1, leadId: ids.l1, conversationId: ids.c1, channel: 'log', trigger: 'lead_hot', dedupeKey: 'k1', status: 'sent', payload: {} } });
    await prisma.notification.create({ data: { tenantId: ids.t2, leadId: ids.l2, conversationId: ids.c2, channel: 'log', trigger: 'lead_hot', dedupeKey: 'k2', status: 'sent', payload: {} } });
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.lead.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.conversation.deleteMany({ where: { tenantId: { in: [ids.t1, ids.t2] } } });
    await prisma.tenant.deleteMany({ where: { id: { in: [ids.t1, ids.t2] } } });
    await prisma.$disconnect();
  });

  it('lists only tenant-scoped leads', async () => {
    const t1 = await prisma.lead.findMany({ where: { tenantId: ids.t1 } });
    expect(t1.map((l) => l.id)).toEqual([ids.l1]);
    const t2 = await prisma.lead.findMany({ where: { tenantId: ids.t2 } });
    expect(t2.map((l) => l.id)).toEqual([ids.l2]);
  });

  it('lists only tenant-scoped notifications', async () => {
    const t1 = await prisma.notification.findMany({ where: { tenantId: ids.t1 } });
    expect(t1.every((n) => n.tenantId === ids.t1)).toBe(true);
    expect(t1).toHaveLength(1);
    const t2 = await prisma.notification.findMany({ where: { tenantId: ids.t2 } });
    expect(t2.every((n) => n.tenantId === ids.t2)).toBe(true);
    expect(t2).toHaveLength(1);
  });
});
