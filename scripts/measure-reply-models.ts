/* eslint-disable no-console */
/**
 * Side-by-side reliability measurement for two chat models, using the REAL
 * scenario suite. It never invents numbers: each model runs in its own child
 * process through `run-reply-scenarios.ts`, which writes a machine-readable
 * summary only after real provider calls.
 *
 * Run:
 *   pnpm scenarios:compare
 *   pnpm scenarios:compare -- --delay 3000
 *   pnpm scenarios:compare -- --models gemini-3.1-flash-lite,gemini-3.5-flash-lite -- arabic
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface StepSummary {
  firstAttemptValid: number;
  retried: number;
  fallback: number;
  reached: number;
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
}

interface Options {
  models: string[];
  delayMs: number;
  passthrough: string[];
  outDir: string;
}

function parseOptions(argv: string[]): Options {
  const value = (flag: string): string | undefined => {
    const inline = argv.find((arg) => arg.startsWith(`${flag}=`));
    if (inline) return inline.slice(flag.length + 1);
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const consumed = new Set<number>();
  for (const flag of ['--models', '--delay', '--out', '--tenant']) {
    const index = argv.indexOf(flag);
    if (index >= 0 && argv[index + 1] !== undefined) consumed.add(index + 1);
  }
  const passthrough = argv.filter(
    (arg, index) => arg !== '--' && !arg.startsWith('--') && !consumed.has(index),
  );
  const models = (value('--models') ?? 'gemini-3.1-flash-lite,gemini-3.5-flash-lite')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  const delay = Number(value('--delay') ?? 3000);
  return {
    models,
    delayMs: Number.isFinite(delay) && delay >= 0 ? delay : 3000,
    passthrough,
    outDir: value('--out') ?? join('tmp', 'measure'),
  };
}

function pct(part: number, total: number): string {
  if (total === 0) return 'n/a';
  return `${part}/${total} (${Math.round((part / total) * 100)}%)`;
}

function main(): void {
  const options = parseOptions(process.argv.slice(2));
  mkdirSync(options.outDir, { recursive: true });
  const summaries: RunSummary[] = [];
  for (const model of options.models) {
    const jsonPath = join(options.outDir, `${model}.json`);
    const transcriptPath = join(options.outDir, `${model}.md`);
    console.log(`\n▶ running ${model} (delay ${options.delayMs} ms)…\n`);
    const result = spawnSync(
      'pnpm',
      [
        'ts-node',
        'scripts/run-reply-scenarios.ts',
        '--',
        '--model',
        model,
        '--delay',
        String(options.delayMs),
        '--json',
        jsonPath,
        '--transcript',
        transcriptPath,
        ...options.passthrough,
      ],
      { stdio: 'inherit', env: process.env },
    );
    if (result.status !== 0) {
      throw new Error(`Scenario run failed for ${model} (exit ${result.status ?? 'signal'})`);
    }
    if (!existsSync(jsonPath)) throw new Error(`No measurement written for ${model}`);
    summaries.push(JSON.parse(readFileSync(jsonPath, 'utf8')) as RunSummary);
  }

  const lines: string[] = [];
  lines.push('| Metric | ' + summaries.map((summary) => summary.model).join(' | ') + ' |');
  lines.push('| --- | ' + summaries.map(() => '---').join(' | ') + ' |');
  const row = (label: string, render: (summary: RunSummary) => string): void => {
    lines.push(`| ${label} | ${summaries.map(render).join(' | ')} |`);
  };
  row('Scenarios', (summary) => String(summary.scenarios));
  row('Fixture match', (summary) => `${summary.matched}/${summary.scenarios}`);
  row('Understanding first-attempt valid', (summary) =>
    pct(summary.understanding.firstAttemptValid, summary.understanding.reached),
  );
  row('Understanding retried', (summary) => String(summary.understanding.retried));
  row('Understanding safe fallback', (summary) => String(summary.understanding.fallback));
  row('Generation first-attempt valid', (summary) =>
    pct(summary.generation.firstAttemptValid, summary.generation.reached),
  );
  row('Generation retried', (summary) => String(summary.generation.retried));
  row('Generation safe fallback', (summary) => String(summary.generation.fallback));
  row('Handoff reasons', (summary) =>
    Object.entries(summary.handoffReasons)
      .map(([reason, count]) => `${reason}=${count}`)
      .join(', ') || 'none',
  );
  row('Latency p50 / p95', (summary) => `${summary.latency.p50} / ${summary.latency.p95} ms`);
  row('Tokens per scenario', (summary) => String(summary.tokens.perScenario));
  row('HTTP 429', (summary) => String(summary.rateLimited429));
  row('Network/timeout errors', (summary) => String(summary.networkErrors));
  row('Estimated cost', (summary) => `$${summary.totalCostUsd.toFixed(6)}`);

  const comparison = [
    '# Reply reliability comparison',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    ...lines,
    '',
    'Transcripts:',
    ...summaries.map(
      (summary) => `- ${summary.model}: \`${join(options.outDir, `${summary.model}.md`)}\``,
    ),
    '',
  ].join('\n');

  const comparisonPath = join(options.outDir, 'comparison.md');
  writeFileSync(comparisonPath, comparison, 'utf8');
  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(comparison);
  console.log(`Comparison written to ${comparisonPath}`);
}

try {
  main();
} catch (error) {
  console.error('\nComparison failed:', error instanceof Error ? error.message : error);
  process.exit(1);
}
