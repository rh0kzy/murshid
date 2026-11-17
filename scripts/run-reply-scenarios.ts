/* eslint-disable no-console */
/**
 * Real-Mistral reply transcript.
 *
 * Runs every scenario in `src/reply/scenarios.ts` through the REAL reply
 * engine: real Mistral understanding + generation, real embeddings/retrieval
 * from Postgres, real verifier, real per-tenant reply config. Nothing is
 * stubbed and nothing is faked.
 *
 * REQUIRES a real MISTRAL_API_KEY. Without one this script prints a clear
 * "REAL RUN WAS NOT DONE" banner and exits non-zero — it never invents a
 * transcript.
 *
 * Run:
 *   MISTRAL_API_KEY=... pnpm scenarios:reply            # all scenarios
 *   MISTRAL_API_KEY=... pnpm scenarios:reply -- 10      # first 10
 *   MISTRAL_API_KEY=... pnpm scenarios:reply -- arabic  # one group
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { parseEnv } from '../src/config/env.schema';
import { LlmFactory } from '../src/llm/llm.factory';
import { MistralProvider } from '../src/llm/mistral.provider';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { AreaResolverService } from '../src/reply/area-resolver.service';
import { ReplyEngineService } from '../src/reply/reply-engine.service';
import { REPLY_SCENARIOS, type ReplyScenario } from '../src/reply/scenarios';
import type { ReplyDecision } from '../src/reply/reply.types';
import { TenantsService } from '../src/tenants/tenants.service';
import { UsageService } from '../src/usage/usage.service';

const SEED_TENANT_SLUG = 'horizon-realty-dubai';

interface Row {
  scenario: ReplyScenario;
  decision: ReplyDecision;
  language: string;
  intent: string;
  confidence: string;
  latencyMs: number;
  costUsd: number;
  reply?: string;
  detail?: string;
}

function selectScenarios(args: string[]): ReplyScenario[] {
  const limit = args.find((arg) => /^\d+$/.test(arg));
  const group = args.find((arg) => !/^\d+$/.test(arg));
  let scenarios = REPLY_SCENARIOS;
  if (group) scenarios = scenarios.filter((scenario) => scenario.group === group);
  if (limit) scenarios = scenarios.slice(0, Number(limit));
  return scenarios;
}

function fmt(value: number, digits = 0): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function printDecision(row: Row): void {
  const decision = row.decision;
  if (decision.action === 'send') {
    console.log(`   reply      : ${decision.text}`);
  } else if (decision.action === 'handoff') {
    console.log(
      `   handoff    : ${decision.reason}${decision.detail ? ` (${decision.detail})` : ''}`,
    );
    if (decision.holdingText) console.log(`   holding    : ${decision.holdingText}`);
  } else {
    console.log(`   skipped    : ${decision.reason}`);
  }
}

async function main(): Promise<void> {
  const apiKey = process.env['MISTRAL_API_KEY'];
  if (!apiKey) {
    console.log('════════════════════════════════════════════════════════════════');
    console.log('REAL MISTRAL RUN WAS NOT DONE: MISTRAL_API_KEY is not set.');
    console.log('This script uses the real provider on purpose; it refuses to');
    console.log('fake a transcript. To run it:');
    console.log('');
    console.log('  1. Get a key at https://console.mistral.ai');
    console.log('  2. docker compose up -d postgres && pnpm prisma db seed');
    console.log('  3. MISTRAL_API_KEY=... pnpm scenarios:reply');
    console.log('════════════════════════════════════════════════════════════════');
    process.exit(1);
  }

  // Full app env (DB, Redis, encryption) comes from .env; the key is forced.
  const env = parseEnv({ ...process.env, MISTRAL_API_KEY: apiKey });
  const prisma = new PrismaClient();
  try {
    const provider = new MistralProvider(env);
    const llmFactory = { create: () => provider } as unknown as LlmFactory;
    const usage = new UsageService(prisma as never);
    const tenants = new TenantsService(prisma as never);
    const knowledge = new KnowledgeService(
      prisma as never,
      llmFactory as never,
      usage as never,
      tenants as never,
    );
    const areas = new AreaResolverService(prisma as never);
    const engine = new ReplyEngineService(env, llmFactory, knowledge, areas, usage);

    const tenantRow = await prisma.tenant.findUnique({ where: { slug: SEED_TENANT_SLUG } });
    if (!tenantRow) {
      throw new Error(`Seed tenant "${SEED_TENANT_SLUG}" not found. Run: pnpm prisma db seed`);
    }
    const tenant = await tenants.getReplySettings(tenantRow.id);
    if (!tenant) throw new Error(`Tenant settings missing for ${SEED_TENANT_SLUG}`);

    const missingEmbeddings = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
      `SELECT count(*)::bigint AS count FROM listings
        WHERE tenant_id = $1 AND status = 'active' AND embedding IS NULL`,
      tenant.id,
    );
    if (Number(missingEmbeddings[0]?.count ?? 0) > 0) {
      throw new Error(
        `${missingEmbeddings[0]?.count} active listings have no embedding. Run: pnpm ts-node scripts/evaluate-retrieval.ts (or re-seed).`,
      );
    }

    const scenarios = selectScenarios(process.argv.slice(2));
    if (scenarios.length === 0) throw new Error('No scenarios matched the filter.');

    console.log('════════════════════════════════════════════════════════════════');
    console.log(`REAL MISTRAL REPLY TRANSCRIPT — tenant ${tenant.slug}`);
    console.log(`Model: ${tenant.replyConfig.model ?? env.MISTRAL_MODEL}`);
    console.log(
      `Scenarios: ${scenarios.length} | config gates: minConfidence=${tenant.replyConfig.minConfidence}`,
    );
    console.log('════════════════════════════════════════════════════════════════\n');

    const rows: Row[] = [];
    for (const [index, scenario] of scenarios.entries()) {
      process.stdout.write(
        `[${index + 1}/${scenarios.length}] ${scenario.id} — "${scenario.text}"\n`,
      );
      const started = Date.now();
      const outcome = await engine.compose({
        tenant,
        conversation: { unclearTurns: scenario.conversationUnclearTurns ?? 0 },
        history: [],
        messages: [
          {
            body: scenario.text,
            type: 'text',
            createdAt: new Date(),
          },
        ],
      });
      const latencyMs = Date.now() - started;
      const costUsd = outcome.usage.reduce((sum, record) => sum + record.costEstimate, 0);
      const row: Row = {
        scenario,
        decision: outcome.decision,
        language: outcome.understanding.language,
        intent: outcome.understanding.intent,
        confidence: outcome.retrieval.confidence,
        latencyMs,
        costUsd,
        reply: outcome.decision.action === 'send' ? outcome.decision.text : undefined,
        detail: outcome.decision.action === 'handoff' ? outcome.decision.detail : undefined,
      };
      rows.push(row);
      console.log(
        `   understood : ${row.language}/${row.intent} | sentiment=${outcome.understanding.sentiment} | confidence=${row.confidence}`,
      );
      console.log(`   entities   : ${JSON.stringify(outcome.entities)}`);
      printDecision(row);
      console.log(`   latency    : ${latencyMs} ms | est. cost $${costUsd.toFixed(6)}\n`);
    }

    const matched = rows.filter((row) => {
      const expected = row.scenario.expected;
      if (row.decision.action !== expected.action) return false;
      if (expected.action === 'handoff' && row.decision.action === 'handoff') {
        return row.decision.reason === expected.reason;
      }
      return true;
    });
    const totalCost = rows.reduce((sum, row) => sum + row.costUsd, 0);
    const latencies = rows.map((row) => row.latencyMs).sort((a, b) => a - b);
    const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
    const p95 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] ?? 0;

    console.log('════════════════════════════════════════════════════════════════');
    console.log('SUMMARY');
    console.log(`  action+reason matches fixture expectation: ${matched.length}/${rows.length}`);
    console.log(`  latency p50 / p95 / max: ${p50} / ${p95} / ${latencies.at(-1)} ms`);
    console.log(`  total estimated cost: $${totalCost.toFixed(6)}`);
    console.log('  note: fixtures pin deterministic handoff reasons; a real model may');
    console.log(
      '        legitimately choose a neighbouring reason (e.g. complaint vs negative_sentiment).',
    );
    const mismatches = rows.filter((row) => !matched.includes(row));
    if (mismatches.length > 0) {
      console.log('\n  MISMATCHES (inspect, do not fake):');
      for (const row of mismatches) {
        const actual =
          row.decision.action === 'handoff'
            ? `${row.decision.action}:${row.decision.reason}`
            : row.decision.action;
        const expected =
          row.scenario.expected.action === 'handoff'
            ? `${row.scenario.expected.action}:${row.scenario.expected.reason}`
            : row.scenario.expected.action;
        console.log(`   - ${row.scenario.id}: expected ${expected}, got ${actual}`);
      }
    }
    console.log('════════════════════════════════════════════════════════════════');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    '\nReal Mistral transcript failed:',
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
