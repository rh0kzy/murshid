#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Replays a fixture payload against the local webhook as if Meta sent it:
 * computes X-Hub-Signature-256 over the exact bytes with WHATSAPP_APP_SECRET
 * (read from .env), then POSTs. Lets you test the full flow without Meta.
 *
 * Usage:
 *   node scripts/replay-webhook.mjs [--url http://localhost:3000] \
 *        [--fixture test/fixtures/whatsapp-text.json] \
 *        [--path /webhooks/whatsapp]
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readEnv(key) {
  const match = readFileSync(resolve(root, '.env'), 'utf8')
    .split('\n')
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/))
    .filter(Boolean)
    .find((m) => m[1] === key);
  return match ? match[2].replace(/^["']|["']$/g, '') : undefined;
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const url = arg('--url', 'http://localhost:3000');
const fixturePath = arg('--fixture', 'test/fixtures/whatsapp-text.json');
const path = arg('--path', '/webhooks/whatsapp');
const secret = process.env.WHATSAPP_APP_SECRET ?? readEnv('WHATSAPP_APP_SECRET');

if (!secret) {
  console.error('WHATSAPP_APP_SECRET not set (in env or .env) — cannot sign the payload.');
  process.exit(1);
}

const fixture = readFileSync(resolve(root, fixturePath));
const signature = 'sha256=' + createHmac('sha256', secret).update(fixture).digest('hex');

const response = await fetch(url + path, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-hub-signature-256': signature,
  },
  body: fixture,
});

console.log(`POST ${url}${path} (${fixturePath})`);
console.log(`status: ${response.status}`);
console.log(`body:   ${await response.text()}`);
process.exit(response.ok ? 0 : 1);
