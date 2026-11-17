# Murshid

WhatsApp AI assistant for real estate agents — built by **Massar Agency** as a multi-tenant SaaS.
Murshid answers property inquiries on WhatsApp (Instagram and Facebook later) in **Arabic, English and French**, qualifies buyers, and alerts the human agent when a lead is hot or when the bot is not confident.

**Status:** foundation + real WhatsApp Cloud API integration + real LLM reply engine (multilingual understanding, grounded generation, deterministic verifier, confidence gates, human handoff, conversation memory, debounce, abuse protection). The engine runs on Mistral behind the `LlmProvider` interface; deterministic tests cover every gate, and a real-provider transcript script exists for evidence.

---

## Architecture overview

One codebase serves many agencies (**tenants**). Each agency is configured with **data, not code**: languages, tone, opening hours, escalation rules and connected channels all live in the `tenants` / `tenant_channels` tables. The LLM (Mistral) sits behind an interface so it can be swapped without touching call sites.

### Invariants

1. **Multi-tenancy from day one** — every business table carries `tenant_id`; every service method takes the tenant id explicitly. There is no API to query across tenants.
2. **Webhooks acknowledge immediately** — the handler verifies the signature, pushes the raw payload to a BullMQ queue, and returns HTTP 200 in milliseconds. All heavy work happens in workers.
3. **No secrets in the repo** — environment variables are validated at startup with zod; the process exits with a readable error if anything is missing. Channel credentials are AES-256-GCM encrypted at rest.
4. **Free-tier friendly** — nothing here requires paid services (the local Graph mock replaces Meta entirely for testing).
5. **Data-driven configuration** — thresholds, languages, hours, escalation rules are tenant columns, not constants.
6. **PII-safe logging** — phone numbers are masked (`+971•••••••67`), tokens and secrets are never logged, webhook rejection logs carry no payload details.

### Message flow

```
                       ┌──────────────────────────── Docker Compose ────────────────────────────┐
                       │                                                                        │
 WhatsApp/IG/FB        │  ┌──────────┐  verify+enqueue ┌──────────┐   consume    ┌────────────┐ │
 ───────────────►  POST /webhooks/:channel ───►  BullMQ "inbound" ──►  Queue consumer     │ │
                       │  │ (ack 200 │                 │ Redis     │               │ (worker)   │ │
                       │  └──────────┘                 └──────────┘               └─────┬──────┘ │
                       │        │                                        │             │
                       │        │ signature ✅                           │ parse (per type:            │
                       │        ▼                                        │ text/audio/image/           │
                       │  401 on bad/missing sig         tenant resolve  │ interactive/location/       │
                       │  (logged w/o payload details)   phone_number_id  │ unsupported) + statuses     │
                       │        │                       → tenant_channels│             │
                       │  ┌──────────────┐                                ▼             │
                       │  │ PostgreSQL   │◄── conversation upsert ── dedupe by wamid ──   │
                       │  │ + pgvector   │    message insert (UNIQUE provider_message_id) │
                       │  └──────────────┘    last_inbound_at (24h window anchor)        │
                       │                                                                 │
                       │   per-message pipeline: dedupe                                  │
                       │   then a debounced "reply-turn" job:                            │
                       │   state-guard → reply-engine (understand → retrieve →           │
                       │   generate → verify) → reply-or-handoff                         │
                       │                                        │                        │
                       │  ┌──────────────┐                      ▼                        │
                       │  │ Graph API    │◄── reply or one holding message               │
                       │  │ (or local    │    (24h window checked, outbound row           │
                       │  │ mock: :4000) │    recorded, usage + latency logged)           │
                       │  └──────────────┘                                               │
                       └─────────────────────────────────────────────────────────────────┘
   status webhooks (sent/delivered/read/failed) → update messages.delivery_status
```

### Folder layout

```
src/
  main.ts                  # bootstrap: env validation → Nest (rawBody: true) → listen
  app.module.ts            # module graph + correlation middleware
  common/                  # Prisma client, correlation ids, pino logger, AES-256-GCM, PII masking
  config/                  # zod-validated environment (ENV token, fail-fast)
  queue/                   # BullMQ: envelope producer + worker (parse/resolve/persist/pipeline)
  webhooks/                # GET verify (plain-text challenge) + POST receive (signature → enqueue)
  channels/                # ChannelConnector interface, WhatsApp connector, Graph client, error mapping
  tenants/                 # tenant resolution + encrypted channel credentials
  pipeline/                # dedupe + state-guard + reply-engine + reply-or-handoff
  reply/                   # understanding schema, prompts/, verifier, engine, config
  knowledge/               # listings KB: embeddings + tenant-scoped vector search
  llm/                     # LlmProvider interface + real Mistral provider + factory
  conversations/           # threads, messages, memory, opt-out, resume, 24h window
  leads/                   # qualification fields persisted from understanding
  handoff/                 # handoff records with reason + summary + lead fields
  common/auth/             # global admin API-key guard + @Public()
  usage/                   # per-tenant tokens, cost estimate, step, latency
  health/                  # /healthz (liveness), /healthz/ready (DB + Redis)
scripts/
  set-channel-credentials.ts  # CLI: store AES-256-GCM-encrypted credentials for a tenant
  replay-webhook.mjs          # replay a signed fixture against the running server
  mock-graph-api.mjs          # local WhatsApp Cloud API mock (outbound + status testing)
test/fixtures/               # realistic Meta webhook payloads (text/audio/image/interactive/location/unsupported/status)
prisma/
  schema.prisma            # multi-tenant schema
  migrations/              # tables, pgvector, WhatsApp tracking, enums, reply engine
  seed.ts                  # demo agency + 6 fake listings
```

### Data model (highlights)

| Table | Purpose | Notable |
|---|---|---|
| `tenants` | agency config | languages, tone, opening hours, escalation rules (JSON) |
| `tenant_channels` | connected channels | unique `(channel, external_account_ref)` → tenant resolution; `credentials` = AES-256-GCM blob |
| `listings` | knowledge base source | full spec; `embedding vector(1024)` via raw SQL + HNSW index |
| `conversations` | one thread per (tenant, channel, contact) | `last_inbound_at` = 24h window anchor; `summary` + `entities` = memory; `opt_out_at`; `unclear_turns`; status includes `handed_off` |
| `messages` | inbound/outbound | `UNIQUE(provider_message_id)` = wamid dedupe; `type`, media fields, `delivery_status`, `failure_reason`; `reply_turn_at`/`reply_turn_id` = debounce claiming |
| `leads` | qualification | purpose, budget, bedrooms, area, property type, sentiment |
| `handoffs` | human ownership | reason (low confidence, complaint, legal, negotiation, verifier mismatch…), summary, lead fields |
| `usage_logs` | metering | tokens in/out, model, cost estimate, `step` (understanding/generation), `latency_ms` |

### WhatsApp Cloud API design

- **Verification (GET)**: `hub.mode=subscribe` + env `WHATSAPP_VERIFY_TOKEN`; the challenge is echoed back **exactly as received, as plain text**.
- **Signature (POST)**: `X-Hub-Signature-256` = HMAC-SHA256 over the **raw request bytes** (NestJS `rawBody: true`) with `WHATSAPP_APP_SECRET`, compared with `crypto.timingSafeEqual` after a length check. Missing/invalid → 401, logged without payload details. POSTs are rejected while the secret is unset.
- **No processing in the handler**: the POST enqueues the untouched payload; parsing, tenant resolution, persistence and replies all happen in the worker.
- **Tenant resolution**: `metadata.phone_number_id` → `tenant_channels.external_account_ref` (unique index, O(1)). Unknown → warning + safe drop, no crash, no cross-tenant fallback.
- **Dedupe**: Meta retries webhooks. The wamid is inserted with a `UNIQUE` constraint; a `P2002` violation returns the existing row and the pipeline is skipped — retries are harmless.
- **Inbound types**: text, audio (media id + mime stored for later transcription), image (media id + caption), interactive replies (button/list title), location, and any unsupported type (stored as `unsupported`, pipeline decides later). Malformed payloads never crash the worker.
- **Status tracking**: `sent/delivered/read/failed` receipts update `messages.delivery_status` (+ `failure_reason`); unknown ids are dropped with a warning.
- **Outbound**: Graph API (plain `fetch`, no SDK), `WHATSAPP_API_VERSION` from env, exponential backoff on 5xx/network (capped), `Retry-After` respected on 429, auth errors terminal. Meta error codes map to typed internal errors: `131047` → 24h-window expired, `131026` → recipient not allowlisted (test numbers), `401` → token error.
- **24-hour window**: `conversations.last_inbound_at` re-arms on every inbound message. Replies outside the window are blocked and recorded with reason `customer_service_window_expired` instead of being sent.
- **Credentials at rest**: AES-256-GCM (`ENCRYPTION_KEY`, exactly 32 bytes, validated at startup). Plaintext tokens exist only inside the code path that uses them and are never logged.
- **Outbound replies** are produced by the reply engine below; the pipeline persists the decision and sends either the grounded reply or one holding message. No reply is sent outside the 24-hour window or while a conversation is handed off.

### Knowledge base & retrieval (v1)

**Embedding text (the retrieval contract).** Each listing is embedded as a deterministic field list, built from structured data + bilingual descriptions + area aliases:

```
listing | reference: HZN-1001 | type: apartment | purpose: sale | price: 3200000.00 AED |
area: Dubai Marina (also: دبي مارينا, المارينا) | bedrooms: 2 | size: 1650 sqft | status: active |
viewing: Daily 10:00–19:00 | payment plan: ... | title: ... | description: ... |
description_en: ... | description_ar: ...
```

Structured fields come first (they answer most buyer questions), the canonical area name wins with all tenant aliases appended once (Arabic alias queries meet the same text), and the exact format is versioned (`EMBEDDING_TEXT_VERSION`) and hashed (`sha256`, stored as `content_hash`) — the model call is **skipped while the hash is unchanged**. FAQ chunks embed as `faq | title: ... | content: ...`.

**Embeddings.** Real `mistral-embed` (1024 dims, matching the `vector(1024)` columns) through the `LlmProvider` abstraction: batched (32/request), retried with exponential backoff, `Retry-After` respected, token usage persisted in `usage_logs` per tenant. Re-embedding runs **in the BullMQ `embeddings` queue, never in the request path** (listing CRUD/import only enqueues).

**Hybrid retrieval.** `KnowledgeService.retrieve({ tenantId, query, filters?, topK? })`:
1. structured filters (purpose, price range, bedrooms, canonicalized area, property type, status=active) applied in SQL first,
2. then vector similarity `1 - (embedding <=> $query)` over the HNSW index, top-k,
3. listings and FAQ chunks searched separately, returned as typed hits with scores.

**Area aliases.** Per-tenant `area_aliases` map community names across languages/spellings (`دبي مارينا`, `المارينا` → `Dubai Marina`; `جي في سي`/`JVC` → `Jumeirah Village Circle`). Used both for filtering and in the embedding text. Seeded for the demo agency.

**Confidence signal.** Pure function of the top similarity score and the gap between #1 and #2:

| Condition | Confidence |
|---|---|
| top ≥ `high` | `high` |
| top ≥ `low` AND gap ≥ `gapMin` | `medium` |
| otherwise (weak or tied) | `low` |

Thresholds come from `tenants.retrieval_config` JSON (`{ high, low, gapMin }`) with defaults in `knowledge/retrieval.constants.ts` (currently `0.72 / 0.52 / 0.04`) — no inline magic numbers. The evaluation script measures the real score distribution and is the place to tune these.

**Failure policy.** Embedding or search failures never crash the pipeline: `retrieve` returns `{ unavailable: true }` and the pipeline's retrieval step flags the context (`retrievalUnavailable`) so the reply step can hand off to a human. Without an API key, embedding is deferred: the queue job retries, content hashes stay unchanged, so nothing re-embeds once a key appears.

**Evaluation.** `scripts/evaluate-retrieval.ts` runs 37 bilingual queries (Arabic, English, mixed, Arabizi, price/area/bedroom based, FAQ questions, and out-of-scope probes) against the seed data with REAL `mistral-embed` vectors, reporting top-1/top-3 hit rates, similarity distributions for hits vs misses, out-of-scope flagging, and a recommended threshold. It refuses to run and fakes nothing without `MISTRAL_API_KEY`:

```bash
MISTRAL_API_KEY=... pnpm ts-node scripts/evaluate-retrieval.ts
```

### Reply engine

The reply engine is deliberately **two model calls per turn, maximum**: one structured *understanding* call and one *generation* call. Retrieval uses embeddings (already tenant-accounted) and the verifier is deterministic — no third LLM call.

**Pipeline per turn**

```
dedupe → state-guard → reply-engine → reply-or-handoff
```

1. **Dedupe** absorbs provider retries (wamid unique).
2. **State guard** loads the tenant reply config + conversation memory and applies every "do not reply" rule before any model call: own business numbers, permanent opt-out (`stop`, `unsubscribe`, `ايقاف`, `الغاء`), handed-off threads, the hourly reply cap, and media-only turns.
3. **Reply engine** understands, retrieves, decides, generates and verifies.
4. **Reply-or-handoff** persists the decision, creates the handoff record, sends one holding message when configured, and enforces the 24-hour window.

**Understanding.** One JSON-mode call returns language/script (`ar`, `en`, `fr`, `mixed`, `arabizi`), intent, sentiment, entities (purpose, budget, bedrooms, area, property type), wants-human, complaint/negotiation/legal flags and an unclear flag. Entities are normalized with the same Arabic/price/bedroom utilities as retrieval, then model values override deterministic gaps. Invalid JSON or provider failure falls back to the deterministic heuristic (`analyzeText`) instead of failing the message.

**Retrieval gate.** Extracted entities become structured filters, then the existing hybrid retrieval + confidence signal runs. The engine gates on `minConfidence` (default `medium`). Retrieval unavailable, low confidence or an empty signal hands off with `low_confidence` rather than letting the model improvise.

**Grounded generation.** WhatsApp-style plain text only: no markdown, no long lists, customer's language/register and the tenant's tone. The prompt carries delimited, nonce-tagged customer text (prompt-injection defence) and only the retrieved listings/FAQs. Prices, sizes, bedroom counts and references must come from retrieved data; anything else must be deferred to the human agent.

**Verifier (deterministic).** After generation, every price, size, bedroom count and listing reference in the draft must appear in the retrieved data (digits inside references like `HZN-1001` are not treated as prices). A mismatch discards the draft, logs the violation class only, and hands off (`verifier_mismatch`). If the model sets `grounded:false`, the draft is discarded the same way.

**Handoff rules** (all configurable per tenant in `tenants.reply_config`, defaults on): low confidence, retrieval unavailable, negative sentiment, complaint, human request, negotiation, legal/mortgage/visa, repeated unclear turns (`maxUnclearTurns=2`), verifier mismatch, media policy, and the hourly cap. A handoff creates a `handoffs` row with reason + summary + lead fields, sets `conversations.status = 'handed_off'`, and sends exactly one localized holding message (`holdingMessageEnabled`). No bot replies while handed off; an admin resumes via `POST /tenants/:tenantId/conversations/:conversationId/resume`.

**Memory.** The last `historyMessages` (default 10) messages, a bounded rolling summary and persisted entities go into the prompts, so the customer does not repeat budget/area/bedrooms. Memory is updated only after a successful turn.

**Debounce.** Every inbound message schedules a `reply-turn` job. The worker re-checks the newest inbound age and re-schedules while inside `debounceMs` (default 3 s), then atomically claims pending inbound rows under a Postgres advisory lock (`pg_try_advisory_xact_lock(hashtext(conversationId))`). Rapid messages become one turn; a follow-up turn is scheduled only if new messages arrived while replying.

**Abuse / loop protection.** `maxRepliesPerHour` (default 8) caps bot replies per conversation; the business's own numbers are ignored; opt-out is permanent and recorded on the conversation.

**Voice / images.** Media-only turns never reach the model. The tenant chooses `ask_to_type` (localized ask-to-type message) or `handoff` (`media_unsupported`).

**Prompts** live in versioned TypeScript files under `src/reply/prompts/` (understanding, generation, prompt utils/delimiters) — never inline at call sites. Each prompt file carries its version marker, and the README documents the design rather than duplicating prompt text.

**Latency and cost.** The transcript script reports p50/p95/max per reply and the engine records `latency_ms` per step in `usage_logs` (understanding/generation) plus estimated cost from `LLM_INPUT_USD_PER_MTOK` / `LLM_OUTPUT_USD_PER_MTOK`. Target is under a few seconds in production. **Measured honestly:** this environment has no `MISTRAL_API_KEY`, so a real provider latency run was **not** performed. Run `pnpm scenarios:reply` with a key to produce the p50/p95 numbers; the script exits non-zero and says the real run was not done when the key is absent.

**Tests and scenarios.** `pnpm test` covers gates, verifier wrong-price/reference, handoffs, debounce/claiming, opt-out, loop cap, injection and the admin guard, plus a 33-scenario suite across Arabic, English, mixed, Arabizi and French. The deterministic scenarios use a fake provider; they do not claim to measure model quality. The real transcript script runs the same scenarios through the real provider, real DB retrieval and real verifier:

```bash
pnpm scenarios:reply            # all 33
pnpm scenarios:reply -- 10      # first 10
pnpm scenarios:reply -- arabic  # one group
```

### Admin API authentication

Every route except the WhatsApp webhook (`GET/POST /webhooks/whatsapp`) and health checks (`/healthz`, `/healthz/ready`) is behind a global `AdminApiKeyGuard`:

- send `x-admin-api-key: <key>` or `Authorization: Bearer <key>`;
- comparison is constant-time (SHA-256 digests + `crypto.timingSafeEqual`), so length and prefixes leak nothing;
- the guard **fails closed** when `ADMIN_API_KEY` is unset (development stays locked until configured);
- startup rejects production without `ADMIN_API_KEY` (minimum 32 characters).

> **Tunnel exposure.** A cloudflared/ngrok URL exposes the whole app, not just the webhook. The webhook is public by design (it verifies Meta's HMAC signature); keep `ADMIN_API_KEY` set and treat the tunnel URL as a secret. Never expose the admin API without the key. Rotate the key if the URL leaks, and take the tunnel down when testing is finished (`Ctrl-C` on cloudflared).

### Listing management API

Tenant-scoped under `/tenants/:tenantId/listings` and protected by admin API-key auth (the path param isolates tenants; the key gates every admin route):

| Endpoint | Notes |
|---|---|
| `POST` | create (zod-validated) |
| `PUT /:listingId` | update (forces re-embedding of changed content) |
| `DELETE /:listingId` | delete |
| `GET` | list (`?limit&offset`) |
| `POST /import` | bulk: `application/json` (`{items:[...]}` or bare array) or `text/csv` (header row) |

Imports are **idempotent by (tenant, reference)**: created/updated rows are reported (`{created, updated, skipped, failed:[{reference,row,reason}]}`), identical content is skipped, per-row failures carry reasons and never abort the batch, and every created/updated row gets an embedding job queued.



- **Raw SQL migrations for anything Prisma can't model** (vector columns, enum type fixes) — committed, applied with `migrate deploy`, never `migrate dev` (it would diff-drop the `embedding` column).
- **Envelope job** (channel + raw payload) rather than one job per event: parsing happens once in the worker; per-message failures are isolated by the pipeline runner; BullMQ retries re-run idempotently thanks to dedupe.
- **zod over Joi** for typed env; empty strings treated as unset.
- **Plain `fetch` for Graph**, no vendor SDK: fewer deps, explicit error handling, trivially mockable.

## Running locally

Requirements: Docker, pnpm (Node ≥ 22 — `mise.toml` pins Node 22).

```bash
cp .env.example .env          # fill values, see table below
docker compose --profile dev up --build -d
curl http://localhost:3000/healthz/ready   # {"status":"ok","checks":{"db":true,"redis":true}}
```

### Useful commands

| Command | What it does |
|---|---|
| `pnpm build` / `pnpm lint` / `pnpm test` | type-check + compile / ESLint / 272 unit + integration tests |
| `pnpm scenarios:reply` | real-Mistral transcript over 33 scenarios (requires `MISTRAL_API_KEY`) |
| `pnpm prisma migrate deploy` / `pnpm prisma db seed` | migrations / idempotent demo seed |
| `pnpm ts-node scripts/set-channel-credentials.ts ...` | store encrypted WhatsApp credentials |
| `node scripts/mock-graph-api.mjs` | local Graph API mock on :4000 |
| `node scripts/replay-webhook.mjs --fixture test/fixtures/whatsapp-text.json` | signed webhook replay |
| `docker compose down -v` | tear down including the data volume |

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | no (default `development`) | `production` enforces the secrets below |
| `PORT` / `LOG_LEVEL` | no | `3000` / `info` |
| `DATABASE_URL` | **yes** | PostgreSQL connection string |
| `REDIS_URL` | **yes** | Redis connection string |
| `ENCRYPTION_KEY` | **yes** | AES-256 key, exactly 32 bytes: `openssl rand -hex 32` |
| `LLM_PROVIDER` / `MISTRAL_API_KEY` / `MISTRAL_MODEL` / `EMBEDDING_MODEL` | key required in production | real chat + embedding calls; default `mistral-small-latest` |
| `LLM_INPUT_USD_PER_MTOK` / `LLM_OUTPUT_USD_PER_MTOK` | no | cost estimation only (USD per 1M tokens), never affects behavior |
| `ADMIN_API_KEY` | required in production (min 32 chars) | global admin auth; unset = admin routes locked (fail closed) |
| `WHATSAPP_VERIFY_TOKEN` | yes for webhook setup | your chosen hub token (Meta dashboard) |
| `WHATSAPP_APP_SECRET` | required in production | Meta App Settings → Basic → App secret |
| `WHATSAPP_API_VERSION` | no (default `v23.0`) | Graph API version, never hardcoded elsewhere |
| `GRAPH_API_BASE_URL` | no (default `graph.facebook.com`) | override to `http://localhost:4000` for the mock |
| `MISTRAL_API_BASE_URL` | no (default `api.mistral.ai`) | override for local mocks of the embeddings API |
| `MISTRAL_API_KEY` | required for embeddings/eval | free tier; see evaluation command below |

## Webhook setup guide (Meta + local testing)

### 1. Meta dashboard

1. Create/choose an app with the **"Connect with customers through WhatsApp"** use case.
2. *WhatsApp → API Setup*: note the **test number**, its **phone_number_id** (the `.../phone-numbers/...` id), and generate a temporary **access token**.
3. *App Settings → Basic*: copy the **App secret** (for signature verification).

### 2. Configure Murshid

```bash
# .env
WHATSAPP_VERIFY_TOKEN=<any strong random string>   # you will paste the same in Meta
WHATSAPP_APP_SECRET=<app secret from Meta>
WHATSAPP_API_VERSION=v23.0
ENCRYPTION_KEY=$(openssl rand -hex 32)
```

Seed + store the tenant credentials (encrypted at rest):

```bash
pnpm prisma db seed
pnpm ts-node scripts/set-channel-credentials.ts \
  --tenant horizon-realty-dubai \
  --phone-number-id <phone_number_id> \
  --access-token <temporary access token>
```

### 3. Expose the local server (free: cloudflared quick tunnel)

```bash
cloudflared tunnel --url http://localhost:3000
# → prints https://<random>.trycloudflare.com
```

Then in *Meta → WhatsApp → Configuration → Webhook*: set the **Callback URL** to
`https://<random>.trycloudflare.com/webhooks/whatsapp` and the **Verify token** to `WHATSAPP_VERIFY_TOKEN`, click *Verify and save* — Meta sends the hub challenge and Murshid echoes it.

Finally, *Webhook fields*: subscribe to the **messages** field.

### 4. Add your phone as a test recipient

*WhatsApp → API Setup → To*: add the phone number you will write from (test numbers only deliver to recipients added in the dashboard).

> If you run the app through `docker compose --profile dev`, make sure `.env` has
> `GRAPH_API_BASE_URL=https://graph.facebook.com` (the default) — inside the container,
> `localhost` would point at the container itself. Use `http://localhost:4000` only
> when running the app on the host together with `scripts/mock-graph-api.mjs`.

### 5. Test with your phone

1. Send a WhatsApp message (text, or a voice note) to the test number.
2. Within the 24h window the bot answers with a grounded reply in the customer's language, or one holding message + handoff when it is not confident.
3. Check the flow: `docker compose logs -f app`, or query the DB:

```bash
docker exec murshid-postgres-1 psql -U murshid -d murshid \
  -c "SELECT direction, type, delivery_status, left(body,40) FROM messages ORDER BY created_at DESC LIMIT 10;"
```

### Testing without Meta (fully local)

```bash
# terminal 1: local Graph mock (outbound + statuses)
GRAPH_API_BASE_URL=http://localhost:4000 node dist/main.js

# terminal 2: mock Graph API + signed replay
node scripts/mock-graph-api.mjs
node scripts/replay-webhook.mjs --fixture test/fixtures/whatsapp-text.json
```

## What is deliberately NOT implemented yet

Media download + voice transcription (media-only turns ask the customer to type or hand off), agent notifications (handoff records exist, outbound alerting does not), lead **scoring** (fields are persisted, cold/warm/hot is not computed), dashboard/UI, raw payload offloading, Instagram/Facebook connectors. Each lives behind a typed interface with `TODO(<area>)` markers.
