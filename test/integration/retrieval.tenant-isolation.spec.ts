import { PrismaClient } from '@prisma/client';
import { KnowledgeService } from '../../src/knowledge/knowledge.service';
import type { PrismaService } from '../../src/common/prisma.service';
import type { LlmFactory } from '../../src/llm/llm.factory';
import { FakeEmbedder } from '../../src/llm/fake-embedder';
import type { UsageService } from '../../src/usage/usage.service';
import type { TenantsService } from '../../src/tenants/tenants.service';
import { createHash } from 'node:crypto';
import { buildListingEmbeddingText } from '../../src/knowledge/embedding-text';

/**
 * INTEGRATION test — requires the compose PostgreSQL (docker compose up -d postgres).
 * Proves the hard multi-tenancy constraint: retrieval NEVER returns another
 * tenant's rows, even when the other tenant's content is highly similar to
 * the query. Skips when no database is reachable.
 */

const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgresql://murshid:murshid_dev@localhost:5432/murshid?schema=public';

// Texts are designed so tenant B's listing shares most tokens with the query —
// a cross-tenant leak would rank it first.
const QUERY = 'sea view 2 bedroom apartment for sale in dubai marina';
const T1_TEXT = 'sea view 2 bedroom apartment for sale in dubai marina reference T1A type apartment purpose sale price 3000000 AED area Dubai Marina bedrooms 2 size 1500 sqft status active title Marina Heights';
const T2_TEXT = 'sea view 2 bedroom apartment for sale in dubai marina reference T2A type apartment purpose sale price 3100000 AED area Dubai Marina bedrooms 2 size 1500 sqft status active title Marina Twin Towers';

jest.setTimeout(20_000);

describe('tenant isolation (integration)', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  let tenantAId = '';
  let tenantBId = '';
  const listingIds = new Map<string, string>();

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return; // skip when DB is not reachable
    }
    const tenantA = await prisma.tenant.upsert({
      where: { slug: 'test-iso-a' },
      update: {},
      create: { slug: 'test-iso-a', name: 'Iso A', languages: ['en'], timezone: 'UTC', openingHours: {}, escalation: {} },
    });
    const tenantB = await prisma.tenant.upsert({
      where: { slug: 'test-iso-b' },
      update: {},
      create: { slug: 'test-iso-b', name: 'Iso B', languages: ['en'], timezone: 'UTC', openingHours: {}, escalation: {} },
    });
    tenantAId = tenantA.id;
    tenantBId = tenantB.id;

    // Seed one listing per tenant with REAL fake-embedder vectors.
    for (const [tenantId, reference, text] of [
      [tenantA.id, 'T1A', T1_TEXT],
      [tenantB.id, 'T2A', T2_TEXT],
    ] as const) {
      await prisma.listing.upsert({
        where: { tenantId_reference: { tenantId, reference } },
        update: {},
        create: {
          tenantId,
          reference,
          title: reference === 'T1A' ? 'Marina Heights' : 'Marina Twin Towers',
          propertyType: 'apartment',
          purpose: 'sale',
          price: 3_000_000,
          currency: 'AED',
          area: 'Dubai Marina',
          bedrooms: 2,
          sizeSqft: 1500,
          status: 'active',
          description: text,
        },
      });
      const listing = await prisma.listing.findUnique({
        where: { tenantId_reference: { tenantId, reference } },
      });
      if (!listing) throw new Error('setup failed');
      listingIds.set(reference, listing.id);
      const vector = await new FakeEmbedder().embed(text);
      const literal = `[${vector.map((v) => v.toFixed(7)).join(',')}]`;
      await prisma.$executeRawUnsafe(
        `UPDATE listings SET embedding = $1::vector, content_hash = $2 WHERE id = $3 AND tenant_id = $4`,
        literal,
        createHash('sha256').update(text).digest('hex'),
        listing.id,
        tenantId,
      );
    }
  });

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: { in: ['test-iso-a', 'test-iso-b'] } } });
    await prisma.$disconnect();
  });

  function knowledge(): KnowledgeService {
    const fake = new FakeEmbedder();
    const factoryStub = {
      embeddingProviderName: () => 'mistral',
      createEmbedding: () => fake,
      defaultEmbeddingModel: () => 'fake',
      dataPolicyFor: () => 'private',
      allowRealTenantData: () => false,
      embeddingDimensions: () => 1024,
    } as unknown as LlmFactory;
    const usageStub = { record: async () => undefined } as unknown as UsageService;
    const tenantsStub = { getTenantById: async () => null } as unknown as TenantsService;
    return new KnowledgeService(
      prisma as unknown as PrismaService,
      factoryStub,
      usageStub,
      tenantsStub,
    );
  }

  it('never returns tenant B listings when searching as tenant A', async () => {
    if (!tenantAId) return; // DB unreachable → skipped setup
    const result = await knowledge().retrieve({ tenantId: tenantAId, query: QUERY });

    expect(result.unavailable).toBe(false);
    expect(result.listings.length).toBeGreaterThan(0);
    const t1Id = listingIds.get('T1A');
    const t2Id = listingIds.get('T2A');
    expect(result.listings.every((hit) => hit.listingId === t1Id)).toBe(true);
    // The highly-similar tenant B listing must not appear.
    expect(result.listings.some((hit) => hit.listingId === t2Id)).toBe(false);
  });

  it('never returns tenant A listings when searching as tenant B', async () => {
    if (!tenantBId) return;
    const result = await knowledge().retrieve({ tenantId: tenantBId, query: QUERY });
    expect(result.unavailable).toBe(false);
    expect(result.listings.length).toBeGreaterThan(0);
    const t1Id = listingIds.get('T1A');
    const t2Id = listingIds.get('T2A');
    expect(result.listings.every((hit) => hit.listingId === t2Id)).toBe(true);
    expect(result.listings.some((hit) => hit.listingId === t1Id)).toBe(false);
  });

  it('resolves a short area name to the tenant listing area instead of filtering to zero', async () => {
    if (!tenantAId) return;
    const result = await knowledge().retrieve({
      tenantId: tenantAId,
      query: QUERY,
      filters: { area: 'Marina' },
    });
    expect(result.unavailable).toBe(false);
    expect(result.listings.map((hit) => hit.listingId)).toContain(listingIds.get('T1A'));
  });

  it('embedListing never writes outside the tenant (guard SQL)', async () => {
    if (!tenantAId) return;
    // Attempt to embed tenant B's listing while claiming tenant A: must no-op.
    const t2Listing = await prisma.listing.findUnique({
      where: { tenantId_reference: { tenantId: tenantBId, reference: 'T2A' } },
    });
    expect(t2Listing).not.toBeNull();
    const knowledgeSvc = knowledge();
    // embedListing with wrong tenant → listing not found → false (no write)
    await expect(knowledgeSvc.embedListing(tenantAId, t2Listing!.id)).resolves.toBe(false);
  });
});

// Reference kept for deterministic embedding-text parity checks.
void buildListingEmbeddingText;
