/* eslint-disable @typescript-eslint/no-explicit-any */
import { TenantsService } from './tenants.service';

describe('TenantsService (dashboard)', () => {
  const prisma = {
    tenant: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    tenantChannel: { findUnique: jest.fn() },
  } as any;

  beforeEach(() => jest.clearAllMocks());
  const svc = new TenantsService(prisma);

  it('lists tenants without exposing credentials', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      { id: 't1', slug: 'a', name: 'A', languages: ['en'], timezone: 'UTC', createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-02') },
    ]);
    const res = await svc.listTenants();
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ id: 't1', slug: 'a', name: 'A' });
    expect(prisma.tenant.findMany).toHaveBeenCalled();
  });

  it('gets tenant detail scoped by id including channels but no credentials', async () => {
    prisma.tenant.findUnique.mockResolvedValue({
      id: 't1', slug: 'a', name: 'A', languages: ['en'], timezone: 'UTC', tone: null,
      openingHours: {}, escalation: {}, retrievalConfig: null, replyConfig: null, alertConfig: null, retentionConfig: null,
      createdAt: new Date(), updatedAt: new Date(),
      channels: [{ channel: 'whatsapp', status: 'connected', externalAccountRef: 'x', displayName: 'WA' }],
    });
    const res = await svc.getTenantDetail('t1');
    expect(prisma.tenant.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 't1' } }));
    expect(res?.channels[0]).toEqual({ channel: 'whatsapp', status: 'connected', externalAccountRef: 'x', displayName: 'WA' });
    expect((res as any).credentials).toBeUndefined();
  });

  it('returns null for unknown tenant detail', async () => {
    prisma.tenant.findUnique.mockResolvedValue(null);
    await expect(svc.getTenantDetail('missing')).resolves.toBeNull();
  });
});
