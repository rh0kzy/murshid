/* eslint-disable no-console */
/**
 * Re-embed listings + FAQs through the BullMQ embeddings queue.
 *
 *   pnpm reembed -- --tenant demo-cedar-crest-realty
 *   pnpm reembed -- --tenant <tenant-uuid>
 *   pnpm reembed -- --all
 *
 * Vectors/content hashes/model ids for the targeted tenants are cleared first
 * so every row is re-embedded with the currently configured model. Jobs go
 * through the same worker as CRUD-triggered embeddings (idempotent job ids,
 * retries, dead-letter). Progress is printed to stdout.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseEnv } from '../src/config/env.schema';
import { MAX_JOB_ATTEMPTS } from '../src/common/queue-reliability';
import { EMBEDDINGS_QUEUE, embeddingJobId } from '../src/queue/embeddings-queue.producer';
import { buildProviders } from './provider-setup';

interface Target {
  tenantId: string;
  slug: string;
  isDemo: boolean;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const tenantIndex = args.indexOf('--tenant');
  const tenantArg = tenantIndex >= 0 ? args[tenantIndex + 1] : undefined;
  const all = args.includes('--all');
  if (!all && !tenantArg) {
    console.error('Usage: pnpm reembed -- --tenant <id|slug> | --all');
    process.exit(1);
  }

  const { env, factory } = buildProviders();
  const embeddingName = factory.embeddingProviderName();
  const embeddingModel = factory.defaultEmbeddingModel(embeddingName);
  console.log(`Re-embed target: ${embeddingName}/${embeddingModel} (dimensions=${env.EMBEDDING_DIMENSIONS})`);

  const prisma = new PrismaClient();
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const queue = new Queue(EMBEDDINGS_QUEUE, {
    connection,
    prefix: `murshid:${env.NODE_ENV}`,
  });

  let targets: Target[] = [];
  try {
    if (all) {
      const rows = await prisma.tenant.findMany({
        select: { id: true, slug: true, isDemo: true },
        orderBy: { name: 'asc' },
      });
      targets = rows;
    } else {
      const row = await prisma.tenant.findFirst({
        where: { OR: [{ id: tenantArg }, { slug: tenantArg }] },
        select: { id: true, slug: true, isDemo: true },
      });
      if (!row) throw new Error(`Tenant "${tenantArg}" not found`);
      targets = [row];
    }

    for (const target of targets) {
      console.log(`\n>>> ${target.slug}${target.isDemo ? ' [DEMO DATA]' : ''} (${target.tenantId})`);
      // Clear stale vectors so mixed-model vectors are never compared while the
      // queue catches up. content_hash is rewritten with the new model id by
      // the worker.
      await prisma.$executeRawUnsafe(
        'UPDATE listings SET embedding = NULL, content_hash = NULL, embedding_model = NULL WHERE tenant_id = $1',
        target.tenantId,
      );
      await prisma.$executeRawUnsafe(
        'UPDATE faq_chunks SET embedding = NULL, content_hash = NULL, embedding_model = NULL WHERE tenant_id = $1',
        target.tenantId,
      );
      const [listings, faqs] = await Promise.all([
        prisma.listing.findMany({ where: { tenantId: target.tenantId }, select: { id: true } }),
        prisma.faqChunk.findMany({ where: { tenantId: target.tenantId }, select: { id: true } }),
      ]);
      const jobs = [
        ...listings.map((row) => ({ kind: 'listing' as const, id: row.id })),
        ...faqs.map((row) => ({ kind: 'faq' as const, id: row.id })),
      ];
      let enqueued = 0;
      for (const job of jobs) {
        const payload = { ...job, tenantId: target.tenantId };
        await queue.add('embed', payload, {
          jobId: embeddingJobId(payload),
          attempts: MAX_JOB_ATTEMPTS,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: 500,
          removeOnFail: 1_000,
        });
        enqueued++;
        if (enqueued % 25 === 0) console.log(`    enqueued ${enqueued}/${jobs.length}...`);
      }
      console.log(`    done: ${enqueued} jobs (${listings.length} listings, ${faqs.length} FAQs).`);
    }
    console.log(`\nAll ${targets.length} tenant(s) queued. Worker is processing them now.`);
  } finally {
    await queue.close();
    await connection.quit();
    await prisma.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error('Re-embed failed:', error.message);
  process.exit(1);
});
