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
 *   pnpm scenarios:reply -- --model gemini-3.5-flash-lite --delay 3000
 *   pnpm scenarios:reply -- --json out.json --transcript out.md
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { AreaResolverService } from '../src/reply/area-resolver.service';
import { ReplyEngineService } from '../src/reply/reply-engine.service';
import { REPLY_SCENARIOS, type ReplyScenario } from '../src/reply/scenarios';
import type { ReplyDecision, ReplyMetrics } from '../src/reply/reply.types';
import { TenantsService } from '../src/tenants/tenants.service';
import { UsageService } from '../src/usage/usage.service';
import type { OpenAiCompatibleStats } from '../src/llm/openai-compatible.provider';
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
  tokensIn: number;
  tokensOut: number;
  metrics: ReplyMetrics;
  rateLimited429: number;
  networkErrors: number;
  reply?: string;
  detail?: string;
}

interface RunSummary {
  model: string;
  scenarios: number;
  matched: number;
  understanding: StepSummary;
  generation: StepSummary;
  handoffReasons: Record<string, number>;
  latency: { p50: number; p95: number; max: number };
  tokens: { input: number; output: number; perScenario: number };
  rateLimited429: number;
  networkErrors: number;
  totalCostUsd: number;
  rows: Array<{
    id: string;
    group: string;
    text: string;
    language: string;
    intent: string;
    confidence: string;
    action: string;
    reason?: string;
    detail?: string;
    reply?: string;
    latencyMs: number;
    tokensIn: number;
    tokensOut: number;
    understanding: { attempts: number; valid: boolean };
    generation?: { attempts: number; valid: boolean };
    rateLimited429: number;
    networkErrors: number;
    expected: ReplyScenario['expected'];
    matches: boolean;
  }>;
}

interface StepSummary {
  /** Calls where the first attempt produced a valid value. */
  firstAttemptValid: number;
  /** Calls that needed the retry attempt. */
  retried: number;
  /** Calls that ended on the deterministic safe fallback. */
  fallback: number;
  /** Denominator: scenarios that reached this step. */
  reached: number;
}

interface Options {
  tenantRef: string;
  group?: string;
  limit?: number;
  model?: string;
  delayMs: number;
  jsonPath?: string;
  transcriptPath?: string;
}

function parseOptions(argv: string[]): Options {
  const value = (flag: string): string | undefined => {
    const inline = argv.find((arg) => arg.startsWith(`${flag}=`));
    if (inline) return inline.slice(flag.length + 1);
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const consumesValue = (arg: string): boolean =>
    ['--tenant', '--model', '--delay', '--json', '--transcript'].includes(arg);
  const leftovers: string[] = [];
  for (const [index, arg] of argv.entries()) {
    if (arg === '--') continue;
    if (arg.startsWith('--')) {
      if (!arg.includes('=') && consumesValue(arg)) continue;
      continue;
    }
    if (index > 0 && consumesValue(argv[index - 1]!) && !argv[index - 1]!.includes('=')) continue;
    leftovers.push(arg);
  }
  const delay = Number(value('--delay') ?? 0);
  return {
    tenantRef: resolveTenantArg(argv, DEMO_SLUG),
    group: leftovers.find((arg) => !/^\d+$/.test(arg)),
    limit: Number(leftovers.find((arg) => /^\d+$/.test(arg)) ?? Number.NaN) || undefined,
    model: value('--model'),
    delayMs: Number.isFinite(delay) && delay > 0 ? delay : 0,
    jsonPath: value('--json'),
    transcriptPath: value('--transcript'),
  };
}

function selectScenarios(options: Options): ReplyScenario[] {
  let scenarios = REPLY_SCENARIOS;
  if (options.group) scenarios = scenarios.filter((scenario) => scenario.group === options.group);
  if (options.limit) scenarios = scenarios.slice(0, options.limit);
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

function summarizeStep(
  rows: Row[],
  pick: (row: Row) => { attempts: number; valid: boolean } | undefined,
): StepSummary {
  let firstAttemptValid = 0;
  let retried = 0;
  let fallback = 0;
  let reached = 0;
  for (const row of rows) {
    const step = pick(row);
    if (!step) continue;
    reached++;
    if (!step.valid) fallback++;
    else if (step.attempts <= 1) firstAttemptValid++;
    else retried++;
  }
  return { firstAttemptValid, retried, fallback, reached };
}

function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))] ?? 0;
}

function buildSummary(
  model: string,
  rows: Row[],
  matched: Row[],
  providerStats: OpenAiCompatibleStats,
): RunSummary {
  const latencies = rows.map((row) => row.latencyMs).sort((a, b) => a - b);
  const handoffReasons: Record<string, number> = {};
  for (const row of rows) {
    if (row.decision.action !== 'handoff') continue;
    const reason = row.decision.reason;
    handoffReasons[reason] = (handoffReasons[reason] ?? 0) + 1;
  }
  const tokensIn = rows.reduce((sum, row) => sum + row.tokensIn, 0);
  const tokensOut = rows.reduce((sum, row) => sum + row.tokensOut, 0);
  return {
    model,
    scenarios: rows.length,
    matched: matched.length,
    understanding: summarizeStep(rows, (row) => row.metrics.understanding),
    generation: summarizeStep(rows, (row) => row.metrics.generation),
    handoffReasons,
    latency: {
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      max: latencies.at(-1) ?? 0,
    },
    tokens: {
      input: tokensIn,
      output: tokensOut,
      perScenario: rows.length ? Math.round((tokensIn + tokensOut) / rows.length) : 0,
    },
    rateLimited429: providerStats.rateLimited429,
    networkErrors: providerStats.networkErrors,
    totalCostUsd: rows.reduce((sum, row) => sum + row.costUsd, 0),
    rows: rows.map((row) => ({
      id: row.scenario.id,
      group: row.scenario.group,
      text: row.scenario.text,
      language: row.language,
      intent: row.intent,
      confidence: row.confidence,
      action: row.decision.action,
      ...(row.decision.action === 'handoff' ? { reason: row.decision.reason } : {}),
      ...(row.detail ? { detail: row.detail } : {}),
      ...(row.reply ? { reply: row.reply } : {}),
      latencyMs: row.latencyMs,
      tokensIn: row.tokensIn,
      tokensOut: row.tokensOut,
      understanding: {
        attempts: row.metrics.understanding.attempts,
        valid: row.metrics.understanding.valid,
      },
      ...(row.metrics.generation
        ? { generation: { attempts: row.metrics.generation.attempts, valid: row.metrics.generation.valid } }
        : {}),
      rateLimited429: row.rateLimited429,
      networkErrors: row.networkErrors,
      expected: row.scenario.expected,
      matches: matched.includes(row),
    })),
  };
}

function renderTranscript(summary: RunSummary, tenantSlug: string, isDemo: boolean): string {
  const lines: string[] = [];
  lines.push(`# Reply scenario transcript — ${summary.model}`);
  lines.push('');
  lines.push(`Tenant: \`${tenantSlug}\`${isDemo ? ' [DEMO DATA]' : ' [REAL TENANT]'}`);
  lines.push(`Scenarios: ${summary.scenarios} | matched fixtures: ${summary.matched}/${summary.scenarios}`);
  lines.push('');
  for (const [index, row] of summary.rows.entries()) {
    const label =
      row.action === 'send'
        ? 'SEND'
        : row.action === 'handoff'
          ? `HANDOFF:${row.reason ?? 'unknown'}`
          : `SKIP:${row.reason ?? 'unknown'}`;
    lines.push(`## ${index + 1}. ${row.id} — ${label}`);
    lines.push('');
    lines.push(`- Customer (${row.group}): ${row.text}`);
    lines.push(`- Understood: ${row.language}/${row.intent} | confidence=${row.confidence}`);
    lines.push(
      `- Attempts: understanding=${row.understanding.attempts}${row.generation ? `, generation=${row.generation.attempts}` : ''}` +
        ` | tokens: ${row.tokensIn} in / ${row.tokensOut} out | ${row.latencyMs} ms`,
    );
    if (row.reply) lines.push(`- Reply: ${row.reply}`);
    if (row.reason) lines.push(`- Handoff: ${row.reason}${row.detail ? ` (${row.detail})` : ''}`);
    if (!row.matches) {
      const expected =
        row.expected.action === 'handoff'
          ? `${row.expected.action}:${row.expected.reason}`
          : row.expected.action;
      lines.push(`- Fixture expectation: ${expected} (differs — inspect, do not fake)`);
    }
    lines.push('');
  }
  lines.push('## Summary');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| --- | --- |');
  lines.push(
    `| Understanding first-attempt valid | ${summary.understanding.firstAttemptValid}/${summary.understanding.reached} |`,
  );
  lines.push(`| Understanding retried | ${summary.understanding.retried} |`);
  lines.push(`| Understanding safe fallback | ${summary.understanding.fallback} |`);
  lines.push(
    `| Generation first-attempt valid | ${summary.generation.firstAttemptValid}/${summary.generation.reached} |`,
  );
  lines.push(`| Generation retried | ${summary.generation.retried} |`);
  lines.push(`| Generation safe fallback | ${summary.generation.fallback} |`);
  lines.push(
    `| Handoff reasons | ${Object.entries(summary.handoffReasons)
      .map(([reason, count]) => `${reason}: ${count}`)
      .join(', ') || 'none'} |`,
  );
  lines.push(
    `| Latency p50 / p95 / max | ${summary.latency.p50} / ${summary.latency.p95} / ${summary.latency.max} ms |`,
  );
  lines.push(
    `| Tokens | ${summary.tokens.input} in / ${summary.tokens.output} out (${summary.tokens.perScenario} per scenario) |`,
  );
  lines.push(`| HTTP 429 | ${summary.rateLimited429} |`);
  lines.push(`| Network/timeout errors | ${summary.networkErrors} |`);
  lines.push(`| Estimated cost | $${summary.totalCostUsd.toFixed(6)} |`);
  lines.push('');
  return lines.join('\n');
}

function printSummary(summary: RunSummary): void {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('SUMMARY');
  console.log(`  model: ${summary.model}`);
  console.log(`  action+reason matches fixture expectation: ${summary.matched}/${summary.scenarios}`);
  console.log(
    `  understanding: first-attempt valid ${summary.understanding.firstAttemptValid}/${summary.understanding.reached}` +
      ` | retried ${summary.understanding.retried} | fallback ${summary.understanding.fallback}`,
  );
  console.log(
    `  generation:    first-attempt valid ${summary.generation.firstAttemptValid}/${summary.generation.reached}` +
      ` | retried ${summary.generation.retried} | fallback ${summary.generation.fallback}`,
  );
  console.log(
    `  handoff reasons: ${Object.entries(summary.handoffReasons)
      .map(([reason, count]) => `${reason}=${count}`)
      .join(', ') || 'none'}`,
  );
  console.log(
    `  latency p50 / p95 / max: ${summary.latency.p50} / ${summary.latency.p95} / ${summary.latency.max} ms`,
  );
  console.log(
    `  tokens: ${summary.tokens.input} in / ${summary.tokens.output} out` +
      ` (${summary.tokens.perScenario}/scenario) | HTTP 429: ${summary.rateLimited429}` +
      ` | network/timeout: ${summary.networkErrors}`,
  );
  console.log(`  total estimated cost: $${summary.totalCostUsd.toFixed(6)}`);
  console.log('  note: fixtures pin deterministic handoff reasons; a real model may');
  console.log('        legitimately choose a neighbouring reason (e.g. complaint vs negative_sentiment).');
  const mismatches = summary.rows.filter((row) => !row.matches);
  if (mismatches.length > 0) {
    console.log('\n  MISMATCHES (inspect, do not fake):');
    for (const row of mismatches) {
      const actual = row.action === 'handoff' ? `${row.action}:${row.reason}` : row.action;
      const expected =
        row.expected.action === 'handoff'
          ? `${row.expected.action}:${row.expected.reason}`
          : row.expected.action;
      console.log(`   - ${row.id}: expected ${expected}, got ${actual}`);
    }
  }
  console.log('════════════════════════════════════════════════════════════════');
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const providers = buildProviders();
  await assertChatReachable(providers);
  const { env, factory } = providers;
  const prisma = new PrismaClient();
  const target = await findScriptTenant(prisma, options.tenantRef);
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

    const loaded = await tenants.getReplySettings(target.id);
    if (!loaded) throw new Error(`Tenant settings missing for ${target.slug}`);
    const tenant = options.model
      ? { ...loaded, replyConfig: { ...loaded.replyConfig, model: options.model } }
      : loaded;
    const model = tenant.replyConfig.model ?? providers.chatModel;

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

    const scenarios = selectScenarios(options);
    if (scenarios.length === 0) throw new Error('No scenarios matched the filter.');
    console.log(
      `Model: ${model} | Scenarios: ${scenarios.length} | delay: ${options.delayMs} ms | ` +
        `gates: minConfidence=${tenant.replyConfig.minConfidence}\n`,
    );

    const chatProvider = factory.createChat() as unknown as {
      statsSnapshot?: () => OpenAiCompatibleStats;
    };
    const statsBefore = chatProvider.statsSnapshot?.() ?? {
      calls: 0,
      attempts: 0,
      rateLimited429: 0,
      networkErrors: 0,
      statusCounts: {},
    };

    const rows: Row[] = [];
    for (const [index, scenario] of scenarios.entries()) {
      if (index > 0 && options.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
      process.stdout.write(`[${index + 1}/${scenarios.length}] ${scenario.id} — "${scenario.text}"\n`);
      const before = chatProvider.statsSnapshot?.() ?? statsBefore;
      const started = Date.now();
      const outcome = await engine.compose({
        tenant,
        conversation: { unclearTurns: scenario.conversationUnclearTurns ?? 0 },
        history: [],
        messages: [{ body: scenario.text, type: 'text', createdAt: new Date() }],
        observability: { scenarioId: scenario.id },
      });
      const latencyMs = Date.now() - started;
      const after = chatProvider.statsSnapshot?.() ?? before;
      const costUsd = outcome.usage.reduce((sum, record) => sum + record.costEstimate, 0);
      const row: Row = {
        scenario,
        decision: outcome.decision,
        language: outcome.understanding.language,
        intent: outcome.understanding.intent,
        confidence: outcome.retrieval.confidence,
        latencyMs,
        costUsd,
        tokensIn: outcome.usage.reduce((sum, record) => sum + record.tokensIn, 0),
        tokensOut: outcome.usage.reduce((sum, record) => sum + record.tokensOut, 0),
        metrics: outcome.metrics,
        rateLimited429: Math.max(0, after.rateLimited429 - before.rateLimited429),
        networkErrors: Math.max(0, after.networkErrors - before.networkErrors),
        reply: outcome.decision.action === 'send' ? outcome.decision.text : undefined,
        detail: outcome.decision.action === 'handoff' ? outcome.decision.detail : undefined,
      };
      rows.push(row);
      console.log(
        `   understood : ${row.language}/${row.intent} | sentiment=${outcome.understanding.sentiment} | confidence=${row.confidence}`,
      );
      console.log(`   entities   : ${JSON.stringify(outcome.entities)}`);
      printDecision(row);
      console.log(
        `   latency    : ${latencyMs} ms | tokens: ${row.tokensIn} in / ${row.tokensOut} out | ` +
          `attempts: u=${row.metrics.understanding.attempts}` +
          `${row.metrics.generation ? ` g=${row.metrics.generation.attempts}` : ''} | est. cost $${costUsd.toFixed(6)}\n`,
      );
    }

    const matched = rows.filter((row) => {
      const expected = row.scenario.expected;
      if (row.decision.action !== expected.action) return false;
      if (expected.action === 'handoff' && row.decision.action === 'handoff') {
        return row.decision.reason === expected.reason;
      }
      return true;
    });
    const statsAfter = chatProvider.statsSnapshot?.() ?? statsBefore;
    const summary = buildSummary(model, rows, matched, {
      ...statsAfter,
      rateLimited429: Math.max(0, statsAfter.rateLimited429 - statsBefore.rateLimited429),
      networkErrors: Math.max(0, statsAfter.networkErrors - statsBefore.networkErrors),
    });
    printSummary(summary);

    if (options.jsonPath) {
      mkdirSync(dirname(options.jsonPath), { recursive: true });
      writeFileSync(options.jsonPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
      console.log(`  machine-readable summary: ${options.jsonPath}`);
    }
    if (options.transcriptPath) {
      mkdirSync(dirname(options.transcriptPath), { recursive: true });
      writeFileSync(
        options.transcriptPath,
        renderTranscript(summary, target.slug, target.isDemo ?? false),
        'utf8',
      );
      console.log(`  readable transcript: ${options.transcriptPath}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('\nReal provider transcript failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
