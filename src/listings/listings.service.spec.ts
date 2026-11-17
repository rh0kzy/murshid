import { ListingsService } from './listings.service';
import type { PrismaService } from '../common/prisma.service';
import type { EmbeddingsQueueProducer } from '../queue/embeddings-queue.producer';

/**
 * Import idempotency tests with an in-memory Prisma stub: importing the same
 * rows twice must create once, then skip; changed rows must update; invalid
 * rows must fail with reasons and not abort the import.
 */

const VALID_ROW = {
  reference: 'HZN-2001',
  title: 'Marina Tower 2BR',
  propertyType: 'apartment',
  purpose: 'sale',
  price: 2_500_000,
  area: 'Dubai Marina',
  bedrooms: 2,
  sizeSqft: 1400,
  status: 'active',
  description: 'Sea view',
};

interface Store {
  listings: Map<string, Record<string, unknown>>;
  enqueued: Array<{ kind: string; tenantId: string; id: string }>;
}

function makeService(): { service: ListingsService; store: Store } {
  const store: Store = { listings: new Map(), enqueued: [] };
  const prismaStub = {
    listing: {
      findUnique: async ({ where }: { where: { tenantId_reference: { tenantId: string; reference: string } } }) =>
        store.listings.get(`${where.tenantId_reference.tenantId}|${where.tenantId_reference.reference}`) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, id: `id-${data['reference']}` };
        store.listings.set(`${data['tenantId']}|${data['reference']}`, row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        for (const [reference, row] of store.listings) {
          if (row['id'] === where.id) {
            const updated = { ...row, ...data };
            store.listings.set(reference, updated);
            return updated;
          }
        }
        throw new Error('not found');
      },
    },
  };
  const embeddingsStub = {
    enqueueEmbedding: async (payload: { kind: string; tenantId: string; id: string }) => {
      store.enqueued.push(payload);
      return 'job';
    },
  };
  const service = new ListingsService(
    prismaStub as unknown as PrismaService,
    embeddingsStub as unknown as EmbeddingsQueueProducer,
  );
  return { service, store };
}

describe('ListingsService.import (idempotency)', () => {
  it('creates on first import, skips identical re-import', async () => {
    const { service, store } = makeService();

    const first = await service.import('t-1', [VALID_ROW, { ...VALID_ROW, reference: 'HZN-2002' }]);
    expect(first.created).toBe(2);
    expect(first.updated).toBe(0);
    expect(first.skipped).toBe(0);
    expect(store.enqueued).toHaveLength(2); // embedding queued per created row

    const second = await service.import('t-1', [VALID_ROW, { ...VALID_ROW, reference: 'HZN-2002' }]);
    expect(second.created).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.skipped).toBe(2); // identical content → skipped, no duplicates
  });

  it('updates changed rows and re-queues their embedding', async () => {
    const { service, store } = makeService();
    await service.import('t-1', [VALID_ROW]);
    store.enqueued.length = 0;

    const changed = { ...VALID_ROW, price: 2_600_000 };
    const report = await service.import('t-1', [changed]);
    expect(report.updated).toBe(1);
    expect(report.skipped).toBe(0);
    expect(store.enqueued).toHaveLength(1); // re-embedding queued for the changed row
  });

  it('fails invalid rows with reasons without aborting the batch', async () => {
    const { service } = makeService();
    const report = await service.import('t-1', [
      VALID_ROW,
      { reference: 'BAD-1', title: 'missing everything' },
      { ...VALID_ROW, reference: 'HZN-2003', price: -5 },
    ]);
    expect(report.created).toBe(1);
    expect(report.failed).toHaveLength(2);
    expect(report.failed[0]?.reason).toMatch(/propertyType|description|price/);
    expect(report.failed.every((f) => f.reason.length > 0)).toBe(true);
  });

  it('imports are tenant-scoped: same reference in another tenant creates separately', async () => {
    const { service, store } = makeService();
    await service.import('t-1', [VALID_ROW]);
    const report = await service.import('t-2', [VALID_ROW]);
    expect(report.created).toBe(1); // not updated against tenant 1's row
    expect(store.listings.size).toBe(2);
  });
});
