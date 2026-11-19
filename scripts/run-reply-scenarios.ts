/* eslint-disable no-console */
/**
 * Real reply transcript against whichever providers are configured.
 *
 * Runs every scenario in `src/reply/scenarios.ts` through the REAL reply engine:
 * real understanding + generation from the configured chat provider, real
 * retrieval from Postgres, real verifier, real per-tenant reply config. If the
 * provider is unreachable it exits non-zero with a clear banner — it never
 * invents a transcript.
 *
 * Defaults to the demo tenant (demo-cedar-crest-realty) so a free provider
 * flagged may-train-on-prompts is allowed by the data-policy guard. Override
 * with --tenant <id|slug>; the guard still applies to that target.
 *
 * Run:
 *   pnpm scenarios:reply                         # all scenarios, demo tenant
 *   pnpm scenarios:reply -- 10                   # first 10
 *   pnpm scenarios:reply -- arabic               # one group
 *   pnpm scenarios:reply -- --tenant <id|slug>   # explicit tenant
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { AreaResolverService } from '../src/reply/area-resolver.service';
import { ReplyEngineService } from '../src/reply/reply-engine.service';
import { REPLY_SCENARIOS, type ReplyScenario } from '../src/reply/scenarios';
import type { ReplyDecision } from '../src/reply/reply.types';
import { TenantsService } from '../src/tenants/tenants.service';
import { UsageService } from '../src/usage/usage.service';
import { assertChatReachable, buildProviders, printBanner } from './provider-setup';
import { findScriptTenant, resolveTenantArg } from './script-tenant';
import { DEMO_SLUG } from './seed-demo';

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
  const cleaned = args.filter((arg, index) => {
    if (arg === '--' || arg.startsWith('--tenant=')) return false;
    if (arg === '--tenant' || args[index - 1] === '--tenant') return false;
    return true;
  });
  const limit = cleaned.find((arg) => /^\d+$/.test(arg));
  const group = cleaned.find((arg) => !/^\d+$/.test(arg));
  let scenarios = REPLY_SCENARIOS;
  if (group) scenarios = scenarios.filter((scenario) => scenario.group === group);
  if (limit) scenarios = scenarios.slice(0, Number(limit));
  return scenarios;
}

function printDecision(row: Row): void {
  const decision = row.decision;
  if (decision.action === 'send') {
    console.log(`   reply      : ${decision.text}`);
  } else if (decision.action === 'handoff') {
    console.log(`   handoff    : ${decision.reason}${decision.detail ? ` (${decision.detail})` : ''}`);
    if (decision.holdingText) console.log(`   holding    : ${decision.holdingText}`);
  } else {
    console.log(`   skipped    : ${decision.reason}`);
  }
}

async function main(): Promise<void> {
  const providers = buildProviders();
  await assertChatReachable(providers);
  const { env, factory } = providers;
  const prisma = new PrismaClient();
  const tenantRef = resolveTenantArg(process.argv.slice(2), DEMO_SLUG);
  const target = await findScriptTenant(prisma, tenantRef);
  printBanner(
    providers,
    `REAL REPLY TRANSCRIPT — tenant ${target.slug}${target.isDemo ? ' [DEMO DATA]' : ' [REAL TENANT]'}`,
  );
  try {
    const usage = new UsageService(prisma as never);
    const tenants = new TenantsService(prisma as never);
    const knowledge = new KnowledgeService(prisma as never, factory, usage as never, tenants as never);
    const areas = new AreaResolverService(prisma as never);
    const engine = new ReplyEngineService(env, factory, knowledge, areas, usage);

    const tenant = await tenants.getReplySettings(target.id);
    if (!tenant) throw new Error(`Tenant settings missing for ${target.slug}`);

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
    console.log(
      `Model: ${tenant.replyConfig.model ?? providers.chatModel} | Scenarios: ${scenarios.length} | ` +
        `gates: minConfidence=${tenant.replyConfig.minConfidence}\n`,
    );

    const rows: Row[] = [];
    for (const [index, scenario] of scenarios.entries()) {
      process.stdout.write(`[${index + 1}/${scenarios.length}] ${scenario.id} — "${scenario.text}"\n`);
      const started = Date.now();
      const outcome = await engine.compose({
        tenant,
        conversation: { unclearTurns: scenario.conversationUnclearTurns ?? 0 },
        history: [],
        messages: [{ body: scenario.text, type: 'text', createdAt: new Date() }],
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
    console.log('        legitimately choose a neighbouring reason (e.g. complaint vs negative_sentiment).');
    const mismatches = rows.filter((row) => !matched.includes(row));
    if (mismatches.length > 0) {
      console.log('\n  MISMATCHES (inspect, do not fake):');
      for (const row of mismatches) {
        const actual = row.decision.action === 'handoff'
          ? `${row.decision.action}:${row.decision.reason}` : row.decision.action;
        const expected = row.scenario.expected.action === 'handoff'
          ? `${row.scenario.expected.action}:${row.scenario.expected.reason}` : row.scenario.expected.action;
        console.log(`   - ${row.scenario.id}: expected ${expected}, got ${actual}`);
      }
    }
    console.log('════════════════════════════════════════════════════════════════');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('\nReal provider transcript failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
