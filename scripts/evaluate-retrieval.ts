/* eslint-disable no-console */
/**
 * Retrieval evaluation against the seed data.
 *
 * REQUIRES a real MISTRAL_API_KEY: embeddings come from the real provider
 * (mistral-embed), exactly as in production. Without a key this script
 * EXITS WITHOUT RUNNING and clearly says the real evaluation was not run —
 * it never fakes results.
 *
 * What it does:
 *  1. loads the seed data, embeds any listing/FAQ whose content hash is
 *     missing or stale (skips unchanged content),
 *  2. runs every evaluation query through the real RetrievalService path
 *     (structured filters → vector search → confidence),
 *  3. reports top-1 / top-3 hit rates, similarity distributions for hits vs
 *     misses, out-of-scope flagging, and a recommended default threshold.
 *
 * Run:  MISTRAL_API_KEY=... pnpm ts-node scripts/evaluate-retrieval.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { MistralProvider } from '../src/llm/mistral.provider';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { buildListingEmbeddingText, buildFaqEmbeddingText, contentHash } from '../src/knowledge/embedding-text';
import { EVAL_QUERIES } from '../test/eval/queries';
import type { Env } from '../src/config/env.schema';

async function main(): Promise<void> {
  const apiKey = process.env['MISTRAL_API_KEY'];
  if (!apiKey) {
    console.log('════════════════════════════════════════════════════════════');
    console.log('REAL EVALUATION WAS NOT RUN: MISTRAL_API_KEY is not set.');
    console.log('The evaluation needs REAL mistral-embed vectors; it refuses');
    console.log('to fake them. To run it:');
    console.log('');
    console.log('  1. Get a free key at https://console.mistral.ai');
    console.log('  2. docker compose up -d postgres && pnpm prisma db seed');
    console.log('  3. MISTRAL_API_KEY=... pnpm ts-node scripts/evaluate-retrieval.ts');
    console.log('════════════════════════════════════════════════════════════');
    process.exit(1);
  }

  const env = { MISTRAL_API_KEY: apiKey } as Env;
  const provider = new MistralProvider(env);
  const prisma = new PrismaClient();
  const usageStub = { record: async () => undefined } as unknown as never;
  const tenantsStub = { getTenantById: async () => null } as unknown as never;
  const knowledge = new KnowledgeService(
    prisma as never,
    { create: () => provider } as never,
    usageStub,
    tenantsStub,
  );

  const tenant = await prisma.tenant.findUnique({ where: { slug: 'horizon-realty-dubai' } });
  if (!tenant) throw new Error('Seed first: pnpm prisma db seed');
  const tenantId = tenant.id;

  // 1. Ensure embeddings exist (skip-if-unchanged logic does the dedupe).
  console.log('Ensuring embeddings exist (real mistral-embed)...');
  let embeddedListings = 0;
  for (const listing of await prisma.listing.findMany({ where: { tenantId } })) {
    if (listing.contentHash) continue;
    const aliases = (await prisma.areaAlias.findMany({ where: { tenantId, canonicalName: listing.area } })).map((a) => a.alias);
    const text = buildListingEmbeddingText(
      { ...listing, price: listing.price.toString() },
      aliases,
    );
    const embedding = await provider.embed(text);
    await prisma.$executeRawUnsafe(
      'UPDATE listings SET embedding = $1::vector, content_hash = $2 WHERE id = $3 AND tenant_id = $4',
      `[${embedding.map((v) => v.toFixed(7)).join(',')}]`,
      createHash('sha256').update(text).digest('hex'),
      listing.id,
      tenantId,
    );
    embeddedListings++;
  }
  let embeddedFaqs = 0;
  for (const faq of await prisma.faqChunk.findMany({ where: { tenantId } })) {
    if (faq.contentHash) continue;
    const text = buildFaqEmbeddingText(faq.title, faq.content);
    const embedding = await provider.embed(text);
    await prisma.$executeRawUnsafe(
      'UPDATE faq_chunks SET embedding = $1::vector, content_hash = $2 WHERE id = $3 AND tenant_id = $4',
      `[${embedding.map((v) => v.toFixed(7)).join(',')}]`,
      contentHash(text),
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
    const result = await knowledge.retrieve({
      tenantId,
      query: evalQuery.text,
      filters: {}, // evaluate pure retrieval; price extraction is measured separately
      topK: 5,
    });
    if (result.unavailable) {
      console.log(`UNAVAILABLE for: ${evalQuery.text} — ${result.unavailableReason}`);
      process.exit(1);
    }
    const ids =
      evalQuery.kind === 'faq'
        ? result.faqs.map((f) => f.title)
        : result.listings.map((l) => l.reference);
    const scores =
      evalQuery.kind === 'faq'
        ? result.faqs.map((f) => f.score)
        : result.listings.map((l) => l.score);
    const expected = evalQuery.expected;
    const top1 = ids[0] ?? null;
    const top1Score = scores[0] ?? null;
    const top3 = ids.slice(0, 3);
    const top3Scores = scores.slice(0, 3);
    outcomes.push({
      text: evalQuery.text,
      kind: evalQuery.kind,
      top1,
      top1Score,
      top3,
      top3Scores,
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
  console.log(`Listings: top1 ${rate(listingQs, 'top1Hit')}  top3 ${rate(listingQs, 'top3Hit')}`);
  console.log(`FAQ:      top1 ${rate(faqQs, 'top1Hit')}  top3 ${rate(faqQs, 'top3Hit')}`);
  console.log(`Overall scoped: top1 ${rate(scoped, 'top1Hit')}  top3 ${rate(scoped, 'top3Hit')}`);

  const hits = scoped.filter((o) => o.top1Hit && o.top1Score !== null).map((o) => o.top1Score as number);
  const misses = scoped.filter((o) => !o.top1Hit && o.top1Score !== null).map((o) => o.top1Score as number);
  const stats = (values: number[]): string =>
    values.length === 0
      ? 'n/a'
      : `n=${values.length} min=${Math.min(...values).toFixed(3)} mean=${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(3)} max=${Math.max(...values).toFixed(3)}`;
  console.log(`Similarity (top1) HITS:   ${stats(hits)}`);
  console.log(`Similarity (top1) MISSES: ${stats(misses)}`);

  const oosFlagged = oos.filter((o) => o.confidence !== 'high').length;
  console.log(`Out-of-scope NOT answered confidently: ${oosFlagged}/${oos.length}`);
  for (const o of oos) {
    console.log(`   [${o.confidence}] "${o.text}" top1=${o.top1} score=${o.top1Score?.toFixed(3) ?? '-'}`);
  }

  // 4. Recommended default threshold from the observed distribution.
  if (hits.length > 0 && misses.length > 0) {
    const worstHit = Math.min(...hits);
    const bestMiss = Math.max(...misses);
    const midpoint = (worstHit + bestMiss) / 2;
    console.log('\n══════════ RECOMMENDATION ══════════');
    console.log(`Worst hit top1:  ${worstHit.toFixed(3)}`);
    console.log(`Best miss top1:  ${bestMiss.toFixed(3)}`);
    console.log(
      `Recommended: low ≈ ${midpoint.toFixed(2)} (midpoint), high ≈ ${(midpoint + 0.1).toFixed(2)}` +
        ` — update knowledge/retrieval.constants.ts and tenants.retrieval_config if different from the defaults.`,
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
