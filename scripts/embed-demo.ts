/* eslint-disable no-console */
/**
 * Generate the real Mistral embeddings for the demo tenant's listings and FAQs.
 * Requires MISTRAL_API_KEY. Only ever targets the dedicated demo tenant.
 *
 *   pnpm demo:embed
 *
 * Re-run safely: unchanged content is skipped via content_hash. After a
 * `pnpm demo:reset`, run this again before recording a live retrieval demo.
 */
import 'dotenv/config';
import { PrismaService } from '../src/common/prisma.service';
import { parseEnv } from '../src/config/env.schema';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { LlmFactory } from '../src/llm/llm.factory';
import { MistralProvider } from '../src/llm/mistral.provider';
import { TenantsService } from '../src/tenants/tenants.service';
import { UsageService } from '../src/usage/usage.service';
import { DEMO_SLUG } from './seed-demo';

async function main(): Promise<void> {
  const env = parseEnv(process.env);
  if (!env.MISTRAL_API_KEY) {
    throw new Error('MISTRAL_API_KEY is required — set it in .env (live embeddings only).');
  }
  const prisma = new PrismaService(env);
  const provider = new MistralProvider(env);
  const knowledge = new KnowledgeService(
    prisma,
    new LlmFactory(provider, env),
    new UsageService(prisma),
    new TenantsService(prisma),
  );
  const tenant = await prisma.tenant.findUnique({ where: { slug: DEMO_SLUG } });
  if (!tenant?.isDemo) throw new Error(`Demo tenant "${DEMO_SLUG}" not found — run pnpm demo:load first.`);
  const result = await knowledge.reembedTenant(tenant.id);
  const [listings, faqs] = await Promise.all([
    // The vector column is raw SQL only (not in Prisma schema); content_hash is
    // written by the embedding step, so it is the typed proxy for "embedded".
    prisma.listing.count({ where: { tenantId: tenant.id, contentHash: { not: null } } }),
    prisma.faqChunk.count({ where: { tenantId: tenant.id, contentHash: { not: null } } }),
  ]);
  console.log(`Demo embeddings OK: embedded ${result.listings} listings + ${result.faqs} FAQs this run; ${listings} listings + ${faqs} FAQs now have vectors.`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
