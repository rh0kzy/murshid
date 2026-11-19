import { PrismaClient } from '@prisma/client';
import { runDemo, idsFor } from '../../scripts/seed-demo';

const prisma = new PrismaClient();
const canDb = Boolean(process.env['DATABASE_URL']);

// A separate demo slug keeps these tests away from the recorded demo tenant.
const SLUG = 'demo-ccr-test';
const IDS = idsFor(SLUG);
const REAL_TENANT_ID = 'demo-test-real-tenant'; // a fixture standing in for a real agency

async function counts(tenantId: string) {
  const [tenant, channels, listings, faqs, aliases, conversations, messages, leads, handoffs, notifications, usage] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.tenantChannel.count({ where: { tenantId } }),
    prisma.listing.count({ where: { tenantId } }),
    prisma.faqChunk.count({ where: { tenantId } }),
    prisma.areaAlias.count({ where: { tenantId } }),
    prisma.conversation.count({ where: { tenantId } }),
    prisma.message.count({ where: { tenantId } }),
    prisma.lead.count({ where: { tenantId } }),
    prisma.handoff.count({ where: { tenantId } }),
    prisma.notification.count({ where: { tenantId } }),
    prisma.usageLog.count({ where: { tenantId } }),
  ]);
  return { tenant, channels, listings, faqs, aliases, conversations, messages, leads, handoffs, notifications, usage };
}

async function cleanup(): Promise<void> {
  await prisma.tenant.deleteMany({ where: { id: { in: [IDS.tenant, REAL_TENANT_ID] } } });
}

(canDb ? describe : describe.skip)('demo dataset (real DB)', () => {
  beforeAll(async () => {
    await cleanup();
    // A "real" tenant fixture: isDemo stays false, with one independent listing.
    await prisma.tenant.create({
      data: { id: REAL_TENANT_ID, slug: 'real-agency-fixture', name: 'Real Agency Fixture', languages: ['en'], timezone: 'UTC', openingHours: {}, escalation: {}, isDemo: false },
    });
    await prisma.listing.create({
      data: { tenantId: REAL_TENANT_ID, reference: 'REAL-1', title: 'Real listing', propertyType: 'apartment', purpose: 'sale', price: '100', area: 'Dubai Marina', sizeSqft: 100, description: 'real' },
    });
    await runDemo('reset', prisma, SLUG);
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('loads a complete, richly-populated dataset', async () => {
    const c = await counts(IDS.tenant);
    expect(c.tenant?.isDemo).toBe(true);
    expect(c.listings).toBe(12);
    expect(c.faqs).toBeGreaterThanOrEqual(10);
    expect(c.aliases).toBeGreaterThanOrEqual(20);
    expect(c.conversations).toBe(40);
    expect(c.messages).toBeGreaterThan(100);
    expect(c.leads).toBeGreaterThanOrEqual(30);
    expect(c.handoffs).toBeGreaterThanOrEqual(6);
    expect(c.notifications).toBeGreaterThanOrEqual(15);
    expect(c.usage).toBeGreaterThanOrEqual(80);
    const scores = await prisma.lead.groupBy({ by: ['score'], where: { tenantId: IDS.tenant }, _count: { _all: true } });
    expect(new Set(scores.map((s) => s.score))).toEqual(new Set(['hot', 'warm', 'cold']));
  });

  it('is idempotent: a second load adds no rows and no duplicates', async () => {
    const before = await counts(IDS.tenant);
    const idsBefore = (await prisma.conversation.findMany({ where: { tenantId: IDS.tenant }, select: { id: true } })).map((r) => r.id).sort();
    await runDemo('load', prisma, SLUG);
    const after = await counts(IDS.tenant);
    const idsAfter = (await prisma.conversation.findMany({ where: { tenantId: IDS.tenant }, select: { id: true } })).map((r) => r.id).sort();
    expect(after).toEqual(before);
    expect(idsAfter).toEqual(idsBefore);
  });

  it('gives the demo tenant exactly one dedicated WhatsApp channel row', async () => {
    const channels = await prisma.tenantChannel.findMany({ where: { tenantId: IDS.tenant } });
    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({
      channel: 'whatsapp',
      status: 'connected',
      externalAccountRef: IDS.channelRef,
    });
    const realChannels = await prisma.tenantChannel.count({ where: { tenantId: REAL_TENANT_ID } });
    expect(realChannels).toBe(0);
  });

  it('keeps an attached Meta phone number across a repeated demo load', async () => {
    const metaPhoneId = 'meta-test-phone-999';
    await prisma.tenantChannel.update({
      where: { tenantId_channel: { tenantId: IDS.tenant, channel: 'whatsapp' } },
      data: { externalAccountRef: metaPhoneId },
    });
    const before = await counts(IDS.tenant);

    // This mirrors set-channel-credentials.ts: it upserts on (tenant, channel)
    // and replaces externalAccountRef with the Meta phone_number_id.
    await runDemo('load', prisma, SLUG);

    const after = await counts(IDS.tenant);
    expect(after).toEqual(before);
    const channels = await prisma.tenantChannel.findMany({ where: { tenantId: IDS.tenant } });
    expect(channels).toHaveLength(1);
    expect(channels[0]?.externalAccountRef).toBe(metaPhoneId);
  });

  it('never mixes demo data into a real tenant', async () => {
    const real = await counts(REAL_TENANT_ID);
    expect(real.tenant?.isDemo).toBe(false);
    expect(real.listings).toBe(1);
    expect(real.conversations).toBe(0);
    expect(real.leads).toBe(0);
    expect(real.handoffs).toBe(0);
    expect(real.notifications).toBe(0);
    expect(real.usage).toBe(0);
    // No demo-format phone ever lands on a real (non-demo) tenant.
    const leaked = await prisma.lead.count({ where: { tenantId: REAL_TENANT_ID, phone: { startsWith: '+000-DEMO-' } } });
    expect(leaked).toBe(0);
    const demoPhones = await prisma.lead.count({ where: { tenantId: IDS.tenant, phone: { startsWith: '+000-DEMO-' } } });
    expect(demoPhones).toBeGreaterThan(0);
  });

  it('refuses to generate ids for a non-demo tenant slug', () => {
    expect(() => idsFor('horizon-realty-dubai')).toThrow(/non-demo/);
  });

  it('remove deletes only the demo tenant and leaves real tenants intact', async () => {
    await runDemo('remove', prisma, SLUG);
    expect(await prisma.tenant.findUnique({ where: { id: IDS.tenant } })).toBeNull();
    const real = await counts(REAL_TENANT_ID);
    expect(real.tenant?.isDemo).toBe(false);
    expect(real.listings).toBe(1);
  });
});
