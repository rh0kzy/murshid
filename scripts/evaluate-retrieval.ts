/* eslint-disable no-console */
/**
 * Retrieval evaluation against the seed data — with whichever chat/embedding
 * providers are configured in the environment.
 *
 * It embeds missing/stale vectors with the REAL configured embedding provider,
 * runs every evaluation query through the real retrieval path, and reports
 * hit rates and similarity distributions. If the provider is unreachable it
 * EXITS WITH A CLEAR BANNER — it never fakes results.
 *
 * Defaults to the demo tenant (demo-cedar-crest-realty) so a free provider
 * flagged may-train-on-prompts is allowed by the data-policy guard. Override
 * with --tenant <id|slug>; the guard still applies to that target.
 *
 * Run:  pnpm ts-node scripts/evaluate-retrieval.ts
 *       pnpm ts-node scripts/evaluate-retrieval.ts -- --tenant <id|slug>
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { buildListingEmbeddingText, buildFaqEmbeddingText, contentHash } from '../src/knowledge/embedding-text';
import { assertEmbeddingDimension } from '../src/llm/embedding-dimension';
import { assertDataPolicyAllowed } from '../src/llm/data-policy';
import { EVAL_QUERIES } from '../test/eval/queries';
import { assertChatReachable, buildProviders, printBanner } from './provider-setup';
import { findScriptTenant, resolveTenantArg } from './script-tenant';
import { DEMO_SLUG } from './seed-demo';

async function main(): Promise<void> {
  const providers = buildProviders();
  await assertChatReachable(providers);
  printBanner(providers, 'REAL RETRIEVAL EVALUATION');

  const { env, factory } = providers;
  const embeddingName = factory.embeddingProviderName();
  const embeddingModel = factory.defaultEmbeddingModel(embeddingName);
  const embeddingProvider = factory.createEmbedding();
  const prisma = new PrismaClient();
  const tenantRef = resolveTenantArg(process.argv.slice(2), DEMO_SLUG);
  const tenant = await findScriptTenant(prisma, tenantRef);
  console.log(`Tenant: ${tenant.slug}${tenant.isDemo ? ' [DEMO DATA]' : ' [REAL TENANT]'}`);
  const usageStub = { record: async () => undefined } as unknown as never;
  const tenantsStub = {
    getTenantById: async () => ({ id: tenant.id, slug: tenant.slug, name: tenant.slug, isDemo: tenant.isDemo }),
  } as unknown as never;
  const knowledge = new KnowledgeService(prisma as never, factory, usageStub, tenantsStub);
  const tenantId = tenant.id;

  // This script embeds directly (not through the queue), so enforce the same
  // data policy explicitly. The guard is never weakened for offline scripts.
  assertDataPolicyAllowed({
    providerName: embeddingProvider.name,
    policy: factory.dataPolicyFor(embeddingProvider.name),
    isDemoTenant: tenant.isDemo,
    allowRealTenantOverride: factory.allowRealTenantData(),
  });

  // 1. Ensure embeddings exist (model-aware content hash does the dedupe).
  console.log(`Ensuring embeddings exist (${embeddingName}/${embeddingModel})...`);
  let embeddedListings = 0;
  for (const listing of await prisma.listing.findMany({ where: { tenantId } })) {
    if (listing.contentHash === contentHash(
      buildListingEmbeddingText({ ...listing, price: listing.price.toString() },
        (await prisma.areaAlias.findMany({ where: { tenantId, canonicalName: listing.area } })).map((a) => a.alias)),
      embeddingModel,
    ) && listing.embeddingModel === embeddingModel) continue;
    const aliases = (await prisma.areaAlias.findMany({ where: { tenantId, canonicalName: listing.area } })).map((a) => a.alias);
    const text = buildListingEmbeddingText({ ...listing, price: listing.price.toString() }, aliases);
    const result = await embeddingProvider.embedBatch({ texts: [text], model: embeddingModel });
    const embedding = result.embeddings[0]!;
    assertEmbeddingDimension(embedding, env.EMBEDDING_DIMENSIONS, embeddingModel);
    await prisma.$executeRawUnsafe(
      'UPDATE listings SET embedding = $1::vector, content_hash = $2, embedding_model = $3 WHERE id = $4 AND tenant_id = $5',
      `[${embedding.map((v) => v.toFixed(7)).join(',')}]`,
      contentHash(text, embeddingModel),
      embeddingModel,
      listing.id,
      tenantId,
    );
    embeddedListings++;
  }
  let embeddedFaqs = 0;
  for (const faq of await prisma.faqChunk.findMany({ where: { tenantId } })) {
    const text = buildFaqEmbeddingText(faq.title, faq.content);
    if (faq.contentHash === contentHash(text, embeddingModel) && faq.embeddingModel === embeddingModel) continue;
    const result = await embeddingProvider.embedBatch({ texts: [text], model: embeddingModel });
    const embedding = result.embeddings[0]!;
    assertEmbeddingDimension(embedding, env.EMBEDDING_DIMENSIONS, embeddingModel);
    await prisma.$executeRawUnsafe(
      'UPDATE faq_chunks SET embedding = $1::vector, content_hash = $2, embedding_model = $3 WHERE id = $4 AND tenant_id = $5',
      `[${embedding.map((v) => v.toFixed(7)).join(',')}]`,
      contentHash(text, embeddingModel),
      embeddingModel,
      faq.id,
      tenantId,
    );
    embeddedFaqs++;
  }
  console.log(`Embedded now: ${embeddedListings} listings, ${embeddedFaqs} FAQ chunks (others already up to date).\n`);

  // 2. Run the queries through the REAL retrieval path.
  interface QueryOutcome {
    text: string;
    kind: string;
    top1: string | null;
    top1Score: number | null;
    top3: string[];
    top3Scores: number[];
    expected: string[];
    top1Hit: boolean;
    top3Hit: boolean;
    confidence: string;
  }
  const outcomes: QueryOutcome[] = [];

  for (const evalQuery of EVAL_QUERIES) {
    const result = await knowledge.retrieve({ tenantId, query: evalQuery.text, filters: {}, topK: 5 });
    if (result.unavailable) {
      console.log(`UNAVAILABLE for: ${evalQuery.text} — ${result.unavailableReason}`);
      process.exit(1);
    }
    const ids = evalQuery.kind === 'faq' ? result.faqs.map((f) => f.title) : result.listings.map((l) => l.reference);
    const scores = evalQuery.kind === 'faq' ? result.faqs.map((f) => f.score) : result.listings.map((l) => l.score);
    const expected = evalQuery.expected;
    const top1 = ids[0] ?? null;
    const top1Score = scores[0] ?? null;
    const top3 = ids.slice(0, 3);
    outcomes.push({
      text: evalQuery.text,
      kind: evalQuery.kind,
      top1,
      top1Score,
      top3,
      top3Scores: scores.slice(0, 3),
      expected,
      top1Hit: expected.length > 0 && top1 !== null && expected.includes(top1),
      top3Hit: expected.length > 0 && top3.some((id) => expected.includes(id)),
      confidence: result.confidence,
    });
    console.log(
      `[${evalQuery.kind.padEnd(12)}] ${evalQuery.text.padEnd(52)} ` +
        `top1=${String(top1).padEnd(12)} score=${top1Score?.toFixed(3) ?? '-'} ` +
        `conf=${result.confidence} top3=[${top3.join(', ')}]`,
    );
  }

  // 3. Metrics.
  const scoped = outcomes.filter((o) => o.kind !== 'out_of_scope');
  const listingQs = scoped.filter((o) => o.kind === 'listing');
  const faqQs = scoped.filter((o) => o.kind === 'faq');
  const oos = outcomes.filter((o) => o.kind === 'out_of_scope');
  const rate = (subset: QueryOutcome[], field: 'top1Hit' | 'top3Hit'): string =>
    `${subset.filter((o) => o[field]).length}/${subset.length} (${((100 * subset.filter((o) => o[field]).length) / Math.max(subset.length, 1)).toFixed(1)}%)`;

  console.log('\n══════════ METRICS ══════════');
  console.log(`Chat: ${providers.chatName}/${providers.chatModel} | Embeddings: ${embeddingName}/${embeddingModel}`);
  console.log(`Listings: top1 ${rate(listingQs, 'top1Hit')}  top3 ${rate(listingQs, 'top3Hit')}`);
  console.log(`FAQ:      top1 ${rate(faqQs, 'top1Hit')}  top3 ${rate(faqQs, 'top3Hit')}`);
  console.log(`Overall scoped: top1 ${rate(scoped, 'top1Hit')}  top3 ${rate(scoped, 'top3Hit')}`);

  const hits = scoped.filter((o) => o.top1Hit && o.top1Score !== null).map((o) => o.top1Score as number);
  const misses = scoped.filter((o) => !o.top1Hit && o.top1Score !== null).map((o) => o.top1Score as number);
  const stats = (values: number[]): string =>
    values.length === 0 ? 'n/a' : `n=${values.length} min=${Math.min(...values).toFixed(3)} mean=${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(3)} max=${Math.max(...values).toFixed(3)}`;
  console.log(`Similarity (top1) HITS:   ${stats(hits)}`);
  console.log(`Similarity (top1) MISSES: ${stats(misses)}`);

  const oosFlagged = oos.filter((o) => o.confidence !== 'high').length;
  console.log(`Out-of-scope NOT answered confidently: ${oosFlagged}/${oos.length}`);
  for (const o of oos) {
    console.log(`   [${o.confidence}] "${o.text}" top1=${o.top1} score=${o.top1Score?.toFixed(3) ?? '-'}`);
  }

  if (hits.length > 0 && misses.length > 0) {
    const worstHit = Math.min(...hits);
    const bestMiss = Math.max(...misses);
    const midpoint = (worstHit + bestMiss) / 2;
    console.log('\n══════════ RECOMMENDATION ══════════');
    console.log(`Worst hit top1:  ${worstHit.toFixed(3)}`);
    console.log(`Best miss top1:  ${bestMiss.toFixed(3)}`);
    console.log(
      `Recommended: low ≈ ${midpoint.toFixed(2)} (midpoint), high ≈ ${(midpoint + 0.1).toFixed(2)}` +
        ' — update knowledge/retrieval.constants.ts and tenants.retrieval_config if different from the defaults.',
    );
  } else {
    console.log('\nRecommendation needs both hits and misses in the scoped set.');
  }

  await prisma.$disconnect();
}

main().catch((error: Error) => {
  console.error(error);
  process.exit(1);
});
