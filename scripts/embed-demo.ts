/* eslint-disable no-console */
/**
 * Embed the demo tenant's listings and FAQs with the configured embedding
 * provider. Idempotent: model-aware content hashes skip unchanged content.
 *
 *   pnpm demo:embed
 *
 * Only ever targets the dedicated demo tenant. For a full tenant/all-tenant
 * re-embed through the queue, use scripts/reembed.ts instead.
 */
import 'dotenv/config';
import { PrismaService } from '../src/common/prisma.service';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { TenantsService } from '../src/tenants/tenants.service';
import { UsageService } from '../src/usage/usage.service';
import { DEMO_SLUG } from './seed-demo';
import { buildProviders } from './provider-setup';

async function main(): Promise<void> {
  const { env, factory } = buildProviders();
  const prisma = new PrismaService(env);
  const knowledge = new KnowledgeService(
    prisma,
    factory,
    new UsageService(prisma),
    new TenantsService(prisma),
  );
  const tenant = await prisma.tenant.findUnique({ where: { slug: DEMO_SLUG } });
  if (!tenant?.isDemo) throw new Error(`Demo tenant "${DEMO_SLUG}" not found — run pnpm demo:load first.`);
  const result = await knowledge.reembedTenant(tenant.id);
  const [listings, faqs] = await Promise.all([
    prisma.listing.count({ where: { tenantId: tenant.id, contentHash: { not: null } } }),
    prisma.faqChunk.count({ where: { tenantId: tenant.id, contentHash: { not: null } } }),
  ]);
  console.log(
    `Demo embeddings OK: embedded ${result.listings} listings + ${result.faqs} FAQs this run; ` +
      `${listings} listings + ${faqs} FAQs now have vectors (${factory.embeddingProviderName()}/${factory.defaultEmbeddingModel(factory.embeddingProviderName())}).`,
  );
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
