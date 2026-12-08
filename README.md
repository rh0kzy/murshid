# Murshid

WhatsApp AI assistant for real estate agents — built by **Massar Agency** as a multi-tenant SaaS.
Murshid answers property inquiries on WhatsApp (Instagram and Facebook later) in **Arabic, English and French**, qualifies buyers, and alerts the human agent when a lead is hot or when the bot is not confident.

**Status:** foundation + real WhatsApp Cloud API integration + real LLM reply engine (multilingual understanding, grounded generation, deterministic verifier, confidence gates, human handoff, conversation memory, debounce, abuse protection) with **provider-independent chat and embeddings** (Mistral, any OpenAI-compatible endpoint, local Ollama). Deterministic tests cover every gate; real-provider transcript/eval scripts exist for evidence. A **fictional, clearly-labelled demo dataset** is included for prospect recordings (see [Demo](#demo-fictional-data)). **Verified here:** migrations, seed, demo load/reset/remove, all P0 dashboard endpoints, unit/integration tests, both builds, a clean clone, a live Gemini `gemini-3.1-flash-lite` chat call (HTTP 200 through the OpenAI-compatible endpoint), and **live Meta WhatsApp delivery end-to-end** (test number + permanent System User token): signed webhook inbound → tenant resolution → grounded replies in English and Arabic delivered and read back, plus the low-confidence path (holding message delivered + human handoff) when no listing matches. Observed happy-path latency on those live tests was ~3–10s per turn (provider-dependent; no percentile is claimed). Chat calls fail over from the primary provider to a configured secondary on transient errors (`CHAT_FALLBACK_PROVIDER`). **Not verified here:** live Ollama embeddings, a production phone number, and App Review; no demo metric is presented as a real result.

---

## Architecture overview

One codebase serves many agencies (**tenants**). Each agency is configured with **data, not code**: languages, tone, opening hours, escalation rules and connected channels all live in the `tenants` / `tenant_channels` tables. Chat and embedding providers sit behind separate interfaces (`ChatProvider` / `EmbeddingProvider`) so either can be swapped without touching call sites. See [LLM providers, data policy & Ollama embeddings](#llm-providers-data-policy--ollama-embeddings).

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
  llm/                     # Chat/Embedding interfaces, Mistral + OpenAI-compatible + Ollama providers, factory, guards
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
| `tenants` | agency config | languages, tone, opening hours, escalation/reply/alert/retention config (JSON) |
| `tenant_channels` | connected channels | unique `(channel, external_account_ref)` → tenant resolution; `credentials` = AES-256-GCM blob |
| `listings` | knowledge base source | full spec; `embedding vector(1024)` via raw SQL + HNSW index |
| `conversations` | one thread per (tenant, channel, contact) | `last_inbound_at` = 24h window anchor; `summary` + `entities` = memory; `opt_out_at`; `unclear_turns`; status includes `handed_off` |
| `messages` | inbound/outbound | `UNIQUE(provider_message_id)` = wamid dedupe; `type`, media fields, `delivery_status`, `failure_reason`; `reply_turn_at`/`reply_turn_id` = debounce claiming |
| `leads` | qualification + CRM | one per (tenant, phone), merged fields, deterministic `score` (hot/warm/cold) + `score_reasons`, pipeline `status` (new/contacted/viewing_booked/won/lost/spam), notes |
| `handoffs` | human ownership | reason, context/summary/lead fields, status; any handoff triggers agent alert |
| `notifications` | agent alerts | channel, trigger, dedupe_key, status (queued/sent/failed/skipped), attempts, errors, timestamps, payload |
| `lead_notes` | agent notes | tenant-scoped notes per lead |
| `usage_logs` | metering | tokens in/out, model, cost estimate, `step`, `latency_ms` |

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

**Embeddings.** Real vectors (1024 dims, matching the `vector(1024)` columns) through the `EmbeddingProvider` abstraction — either Mistral or a local Ollama model. Batched (32/request), retried with exponential backoff, `Retry-After` respected, token usage persisted in `usage_logs` per tenant. The output dimension is checked at startup and first use against `EMBEDDING_DIMENSIONS`. The **model id is stored with every vector and included in `content_hash`**, so switching models invalidates all rows; retrieval refuses to compare mixed-model vectors. Re-embedding runs **in the BullMQ `embeddings` queue, never in the request path** (listing CRUD/import only enqueues).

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

**Failure policy.** Embedding or search failures never crash the pipeline: `retrieve` returns `{ unavailable: true }` and the pipeline's retrieval step flags the context (`retrievalUnavailable`) so the reply step can hand off to a human. Without an API key, embedding is deferred: the queue job retries, content hashes stay unchanged, so nothing re-embeds once a key appears. Chat-provider outages are handled the same safe-degradation way: a 503/timeout on the generation call does not crash the turn and is not reported as `generation_invalid` — it hands off with `reason: other`, `detail: 'provider_unavailable'`, and sends the configured holding message. There is no automatic failover to another chat provider; degradation is safe-degradation only.

**Evaluation.** `scripts/evaluate-retrieval.ts` runs 37 bilingual queries (Arabic, English, mixed, Arabizi, price/area/bedroom based, FAQ questions, and out-of-scope probes) with the **configured** embedding provider, reporting top-1/top-3 hit rates, similarity distributions for hits vs misses, out-of-scope flagging, and a recommended threshold. It prints the provider/model and tenant, probes the chat provider first, and enforces the data-policy guard on its direct embedding calls. If the provider is unreachable it exits non-zero and fakes nothing. It targets the **demo tenant by default** (so a `may-train-on-prompts` provider is allowed); override with `--tenant <id|slug>`:

```bash
pnpm ts-node scripts/evaluate-retrieval.ts
pnpm ts-node scripts/evaluate-retrieval.ts -- --tenant <id|slug>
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

**Handoff rules** (all configurable per tenant in `tenants.reply_config`, defaults on): low confidence, retrieval unavailable, negative sentiment, complaint, human request, negotiation, legal/mortgage/visa, repeated unclear turns (`maxUnclearTurns=2`), verifier mismatch, media policy, provider unavailable (chat provider 503/timeout, `detail: 'provider_unavailable'`), and the hourly cap. A handoff creates a `handoffs` row with reason + summary + lead fields, sets `conversations.status = 'handed_off'`, and sends exactly one localized holding message (`holdingMessageEnabled`). No bot replies while handed off; an admin resumes via `POST /tenants/:tenantId/conversations/:conversationId/resume`.

**Memory.** The last `historyMessages` (default 10) messages, a bounded rolling summary and persisted entities go into the prompts, so the customer does not repeat budget/area/bedrooms. Memory is updated only after a successful turn.

**Debounce.** Every inbound message schedules a `reply-turn` job. The worker re-checks the newest inbound age and re-schedules while inside `debounceMs` (default 3 s), then atomically claims pending inbound rows under a Postgres advisory lock (`pg_try_advisory_xact_lock(hashtext(conversationId))`). Rapid messages become one turn; a follow-up turn is scheduled only if new messages arrived while replying.

**Abuse / loop protection.** `maxRepliesPerHour` (default 8) caps bot replies per conversation; the business's own numbers are ignored; opt-out is permanent and recorded on the conversation.

**Voice / images.** Media-only turns never reach the model. The tenant chooses `ask_to_type` (localized ask-to-type message) or `handoff` (`media_unsupported`).

**Prompts** live in versioned TypeScript files under `src/reply/prompts/` (understanding, generation, prompt utils/delimiters) — never inline at call sites. Each prompt file carries its version marker, and the README documents the design rather than duplicating prompt text.

**Latency and cost.** The transcript script reports p50/p95/max per reply, the configured provider/model, and the engine records `latency_ms` per step in `usage_logs` plus estimated cost from the **per-model `LLM_PRICE_TABLE_JSON`** (free providers default to $0). The price table is separate from the budget guard (`reply_config.maxCostUsdPerDay`), which still applies. **Measured honestly:** no end-to-end reply latency run was performed here. Run `pnpm scenarios:reply` with a reachable provider to produce p50/p95; the script exits non-zero rather than fabricating a transcript.

**Tests and scenarios.** `pnpm test` covers gates, verifier wrong-price/reference, handoffs, debounce/claiming, opt-out, loop cap, injection and the admin guard, plus a 33-scenario suite across Arabic, English, mixed, Arabizi and French. The deterministic scenarios use a fake provider; they do not claim to measure model quality. The real transcript script runs the same scenarios through the real provider, real DB retrieval and real verifier:

```bash
pnpm scenarios:reply                         # all 33, demo tenant by default
pnpm scenarios:reply -- 10                   # first 10
pnpm scenarios:reply -- arabic               # one group
pnpm scenarios:reply -- --tenant <id|slug>   # explicit tenant
```

Both offline scripts default to the demo tenant (`demo-cedar-crest-realty`) so the
free Gemini provider passes the data-policy guard; the guard itself is unchanged
and still blocks real tenants on a `may-train-on-prompts` provider.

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
pnpm install                  # host-side tools: migrate, seed, demo, tests, builds
docker compose --profile dev up --build -d
curl http://localhost:3000/healthz/ready   # {"status":"ok","checks":{"db":true,"redis":true}}
pnpm prisma generate          # host-side Prisma client (the container generates its own)
```

`pnpm install` is required for any host-side `pnpm` command; without it `pnpm prisma ...` fails with `Command "prisma" not found`. The Compose app runs migrations and the base seed itself on boot; the extra commands above let you re-run them and load the demo dataset from the host.

### Useful commands

| Command | What it does |
|---|---|
| `pnpm build` / `pnpm lint` / `pnpm test` | type-check + compile / ESLint / all unit + integration tests |
| `pnpm scenarios:reply` | real transcript over 33 scenarios using the configured chat provider (must be reachable) |
| `pnpm reembed -- --tenant <id|slug>` | clear + re-embed one tenant via the embeddings queue (progress printed) |
| `pnpm reembed -- --all` | clear + re-embed every tenant via the queue |
| `pnpm ts-node scripts/replay-hot-lead-alert.ts` | local replay: simulate hot lead, print rendered alert text + notification record (DB) |
| `pnpm prisma migrate deploy` / `pnpm prisma db seed` | migrations / idempotent demo seed |
| `pnpm ts-node scripts/set-channel-credentials.ts ...` | store encrypted WhatsApp credentials |
| `node scripts/mock-graph-api.mjs` | local Graph API mock on :4000 |
| `node scripts/replay-webhook.mjs --fixture test/fixtures/whatsapp-text.json` | signed webhook replay |
| `docker compose down -v` | tear down including the data volume |

## Demo (fictional data)

For prospect recordings. All of it is **fake** and labelled as such: a dedicated tenant `demo-cedar-crest-realty` ("Cedar & Crest Realty", `isDemo=true`, shown with a **Demo data** badge in the dashboard), 12 fictional listings across real Dubai communities, 14 days of activity (40 conversations in Arabic/English/mixed, hot/warm/cold leads, handoffs, viewing request, complaint, negotiation, out-of-scope question), matching `usage_logs` and `notifications`. Fake phones use the non-routable `+000-DEMO-####` format; URLs use `example.com`. Real tenants are never written to.

```bash
pnpm demo:load     # idempotent: upserts knowledge, inserts activity only if missing
pnpm demo:reset    # delete demo tenant data and reload with a fresh 14-day window
pnpm demo:remove   # delete the demo tenant and all its data (cascade)
pnpm demo:embed    # optional: embed demo data with the configured embedding provider
```

Run `pnpm demo:embed` after `demo:load`/`demo:reset` before recording a **live** retrieval demo — otherwise listings and FAQs have no vectors and the bot cannot ground its replies. It is safe to re-run (unchanged content is skipped).

Requires the setup in [Running locally](#running-locally) (`pnpm install`, `.env`, database up). First run `pnpm prisma migrate deploy && pnpm prisma db seed`. The dashboard flags the tenant with a **Demo data** badge; never present these metrics as real results.

- **Live demo script (exact messages, expected behaviour, credential dependencies):** [`docs/demo-script.md`](docs/demo-script.md)
- **Recording checklist (two phones, 24-hour window, tunnel, reset, what to blur):** [`docs/demo-recording-checklist.md`](docs/demo-recording-checklist.md)
- Steps that need a reachable chat/embedding provider (understanding/generation/embeddings) or real Meta credentials (webhook in/out, agent alerts) are marked in the script. Without them, use the seeded conversations and `pnpm ts-node scripts/replay-hot-lead-alert.ts` — and say so on camera. Note: a `may-train-on-prompts` provider is blocked for real tenants; use the demo tenant or set a private provider.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | no (default `development`) | `production` enforces the secrets below |
| `PORT` / `LOG_LEVEL` | no | `3000` / `info` |
| `DATABASE_URL` | **yes** | PostgreSQL connection string |
| `REDIS_URL` | **yes** | Redis connection string |
| `ENCRYPTION_KEY` | **yes** | AES-256 key, exactly 32 bytes: `openssl rand -hex 32` |
| `CHAT_PROVIDER` (`LLM_PROVIDER` legacy alias) / `EMBEDDING_PROVIDER` | no | `mistral` / `openai-compatible` / `ollama` for chat; `mistral` / `ollama` for embeddings. Selected independently. |
| `MISTRAL_API_KEY` / `MISTRAL_MODEL` / `EMBEDDING_MODEL` | when Mistral selected | `mistral-small-latest` / `mistral-embed` |
| `OPENAI_COMPATIBLE_BASE_URL` / `OPENAI_COMPATIBLE_API_KEY` / `OPENAI_COMPATIBLE_MODEL` | when `openai-compatible` selected | any `/v1/chat/completions` endpoint (Gemini, Groq, Cerebras, GitHub Models, OpenRouter) |
| `OLLAMA_BASE_URL` / `OLLAMA_CHAT_MODEL` / `OLLAMA_EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | when Ollama selected | `http://127.0.0.1:11434`, must match `vector(1024)` |
| `MISTRAL_DATA_POLICY` / `OPENAI_COMPATIBLE_DATA_POLICY` / `OLLAMA_DATA_POLICY` | no | `private` or `may-train-on-prompts` |
| `ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS` | no (default `false`) | loud override; enabling it for real tenants requires a reviewed data agreement |
| `LLM_JSON_MODE_PROVIDERS` / `LLM_PRICE_TABLE_JSON` | no | comma-separated reliable-JSON providers / per-model USD-per-1M-tokens JSON (empty = free) |
| `LLM_JSON_SCHEMA_PROVIDERS` | no (default empty) | providers with native JSON-schema structured output (verified on Gemini's OpenAI-compatible endpoint) |
| `LLM_UNDERSTANDING_MAX_TOKENS` / `LLM_GENERATION_MAX_TOKENS` | no | output budgets (`800` / `1200`); reasoning tokens count against them |
| `LLM_REASONING_EFFORT` | no | `minimal` / `low` / `medium` / `high` for OpenAI-compatible reasoning models |
| `LLM_HTTP_MAX_ATTEMPTS` / `LLM_RETRY_BASE_DELAY_MS` / `LLM_RETRY_MAX_DELAY_MS` | no | retry policy for 429/5xx/network (`4` / `500` / `8000`) |
| `LLM_DEBUG_CAPTURE` / `LLM_DEBUG_CAPTURE_DIR` / `LLM_DEBUG_CAPTURE_MAX_CHARS` | no (default off) | opt-in masked raw capture, **demo tenants only**, for diagnosing provider failures |
| `LLM_INPUT_USD_PER_MTOK` / `LLM_OUTPUT_USD_PER_MTOK` | no | legacy scalar price fallback (default `0` = free) |
| `ADMIN_API_KEY` | required in production (min 32 chars) | global admin auth; unset = admin routes locked (fail closed) |
| `WHATSAPP_VERIFY_TOKEN` | yes for webhook setup | your chosen hub token (Meta dashboard) |
| `WHATSAPP_APP_SECRET` | required in production | Meta App Settings → Basic → App secret |
| `WHATSAPP_API_VERSION` | no (default `v23.0`) | Graph API version, never hardcoded elsewhere |
| `GRAPH_API_BASE_URL` | no (default `graph.facebook.com`) | override to `http://localhost:4000` for the mock |
| `MISTRAL_API_BASE_URL` | no (default `api.mistral.ai`) | override for local mocks of the embeddings API |
| `MISTRAL_API_KEY` | required for embeddings/eval | free tier; see evaluation command below |

## LLM providers, data policy & Ollama embeddings

Chat and embeddings are selected **independently**. `LlmFactory.createChat()` and
`createEmbedding()` return the configured implementation; every configured
provider carries a data policy. A tenant can override the provider/model per
agency in `tenants.reply_config` (`chatProvider`, `embeddingProvider`,
`embeddingModel`, `model`). Providers use a shared HTTP layer with the same
timeout (30s chat / 60s embed), 4-attempt exponential backoff, and `Retry-After`
handling as the rest of the app.

### Data policy (read this first)

| Provider type | Default policy | Real customer data |
|---|---|---|
| Mistral (paid API) | `private` | Allowed |
| Local Ollama | `private` | Allowed — prompts never leave the machine |
| OpenAI-compatible free endpoints (Gemini free tier, Groq, Cerebras, GitHub Models, OpenRouter free, etc.) | `may-train-on-prompts` | **Blocked** for real tenants; allowed only for the demo tenant |

`assertDataPolicyAllowed()` runs before every chat and embedding call. When a
`may-train-on-prompts` provider is about to receive a real tenant's messages it
throws, logs a clear `DATA POLICY BLOCK` error, and the pipeline hands off
instead of sending. To override deliberately (you have verified the provider's
data-processing terms), set:

```bash
ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS=true
```

Never commit provider keys. They belong in the local, git-ignored `.env` only.

### Setup A — Gemini through the OpenAI-compatible provider (no code change)

```bash
CHAT_PROVIDER=openai-compatible
OPENAI_COMPATIBLE_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
OPENAI_COMPATIBLE_API_KEY=<your-key>
OPENAI_COMPATIBLE_MODEL=gemini-3.1-flash-lite
OPENAI_COMPATIBLE_DATA_POLICY=may-train-on-prompts
EMBEDDING_PROVIDER=mistral   # or ollama (below)
LLM_JSON_MODE_PROVIDERS=mistral   # Gemini uses strict prompt + retry instead of JSON mode
LLM_JSON_SCHEMA_PROVIDERS=openai-compatible   # native JSON schema for understanding
```

The same three variables work for Groq (`https://api.groq.com/openai/v1`),
Cerebras, GitHub Models, OpenRouter and Ollama's `/v1` — only the base URL,
key and model change. Verified here: `gemini-3.1-flash-lite` responds HTTP 200
on both the native and OpenAI-compatible endpoints.

### Setup B — local Ollama (chat + embeddings, fully private)

Install Ollama (Linux):

```bash
curl -fsSL https://ollama.com/install.sh | sh
ollama serve &                              # or: systemctl enable --now ollama
```

Pull a **1024-dimensional** embedding model (the pgvector column is
`vector(1024)`) and a chat model:

```bash
ollama pull mxbai-embed-large     # 1024 dimensions
ollama pull llama3.2              # chat
```

Verify the embedding dimension before configuring the app:

```bash
curl http://127.0.0.1:11434/api/embed \
  -d '{"model":"mxbai-embed-large","input":"dimension check"}' \
  | python3 -c 'import json,sys; print(len(json.load(sys.stdin)["embedding"][0]))'
# must print 1024
```

Configure:

```bash
CHAT_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_CHAT_MODEL=llama3.2
EMBEDDING_PROVIDER=ollama
OLLAMA_EMBEDDING_MODEL=mxbai-embed-large
EMBEDDING_DIMENSIONS=1024
OLLAMA_DATA_POLICY=private
```

The dimension is validated at startup and on first use. A wrong-size model
fails with a clear `EmbeddingDimensionError` naming the model, actual and
expected dimensions — e.g. `nomic-embed-text` (768) is refused. No model name
is hardcoded as the only option: any model returning 1024 floats works.

### Setup C — Mistral (unchanged)

```bash
CHAT_PROVIDER=mistral
EMBEDDING_PROVIDER=mistral
MISTRAL_API_KEY=<your-key>
MISTRAL_MODEL=mistral-small-latest
EMBEDDING_MODEL=mistral-embed
```

### Structured output with unreliable models

Understanding is JSON; generation is plain text. A customer reply is plain
text, so asking the model to wrap it in JSON only adds failure modes
(truncated or fenced JSON, renamed keys). Generation therefore asks for the
reply itself and uses the exact marker `MURSHID_INSUFFICIENT_GROUNDING` when
the knowledge base cannot answer; that marker still maps to the existing safe
handoff, and the verifier is unchanged.

For understanding, providers listed in `LLM_JSON_SCHEMA_PROVIDERS` receive a
native `response_format: json_schema` (verified on Gemini's OpenAI-compatible
endpoint), which also stops the model from omitting required keys. Providers
listed in `LLM_JSON_MODE_PROVIDERS` receive `json_object`. Everything else gets
a strict JSON instruction, `extractJsonObject` + Zod validation, one cheap
repair for truncated JSON, then a single retry with a stricter prompt before
the existing heuristic (understanding) or handoff (generation). A malformed
model response never crashes the pipeline.

### Re-embedding after a model switch

The model id is part of `content_hash`, so changing `EMBEDDING_MODEL`,
`OLLAMA_EMBEDDING_MODEL`, or a tenant's `embeddingModel` invalidates every
vector. Run through the queue (never in the request path):

```bash
# one tenant (id or slug), or every tenant:
pnpm reembed -- --tenant demo-cedar-crest-realty
pnpm reembed -- --all
```

The command clears stale vectors/hashes, enqueues one job per listing and FAQ
(idempotent job ids, 3 attempts, dead-letter), and prints progress. Until a
row is re-embedded, retrieval for that tenant returns `unavailable` with a
`Mixed embedding models ... Re-embed this tenant` reason rather than comparing
incompatible vectors. For the demo dataset only:

```bash
pnpm demo:load && pnpm demo:embed
```

### Cost metering

`LLM_PRICE_TABLE_JSON` is a per-model price table, e.g.:

```bash
LLM_PRICE_TABLE_JSON='{"mistral-small-latest":{"input":0.1,"output":0.3}}'
```

Prices are USD per 1M tokens. An empty table means free ($0) — correct for
local Ollama and free tiers. Tokens are logged on every chat and embedding
call; estimates feed `usage_logs` and the existing per-tenant budget guard.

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
pnpm demo:load   # creates the demo tenant's dedicated WhatsApp channel row
pnpm ts-node scripts/set-channel-credentials.ts \
  --tenant demo-cedar-crest-realty \
  --phone-number-id <phone_number_id> \
  --access-token <temporary access token>
```

`pnpm demo:load` is repeatable after credentials are attached: the channel row
is keyed by `(tenant, channel)`, so the Meta `phone_number_id` is preserved.
Webhooks resolve tenants by `phone_number_id`, so a number already attached to
another tenant must be detached there first.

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

### Lead qualification & scoring (rule-based, explainable)

- **One lead per (tenant, customer phone)**. Upserted after each turn from conversation entities and contact: `intent/purpose`, `budgetMin/Max`, `currency`, canonical `area`, `bedrooms`, `propertyType`, `timeline`, `buyerType` (`end_user|investor`), `name`, `language`, `sourceChannel`, `listingOfInterest`, `conversationId`. **Merge rule:** known values are never overwritten with empty/null; new non-empty values fill gaps. Conversation association updates to the latest turn.
- **Qualification score** `score = hot|warm|cold` is computed **deterministically** (no LLM calls) from merged state + behavior signals and stored with **`scoreReasons[]`** (explainable) and `previousScore`.
  - **Signals/weights (defaults, tenant-configurable in `alertConfig.scoring`):** intent (+1), budget given (+2), area (+1), bedrooms (+1), property type (+1), timeline given (+1), short timeline e.g. now/this week/هذا الأسبوع (+2), viewing request (+3), repeated engagement ≥3 inbound turns (+1), asked for a human (+3), buyer profile/name/type (+1).
  - **Thresholds (defaults):** `warm >= 4`, `hot >= 8`, `repeatedEngagementTurns = 3`. All weights/thresholds overridable per tenant.
- **Pipeline status** (agent-managed, separate from score): `new | contacted | viewing_booked | won | lost | spam` (default `new`, never auto-downgraded by scoring).
- Implementation: `src/leads/lead-scoring.ts` (pure), `src/leads/leads.service.ts` (merge + persist).

### Real-time alerts to the human agent

**Triggers**
- `lead_hot`: lead becomes **hot for the first time** or after a **meaningful upgrade** (cold→warm/hot, warm→hot).
- `handoff`: **any** handoff raised (low confidence, complaint, human request, legal/negotiation, verifier mismatch, loop limit, media unsupported, etc.).
- `viewing_request`: explicit viewing intent.

**Dedupe & quiet hours**
- Dedupe key `(tenant, lead, trigger/reason family)`; no repeated alert within configurable cooldown (`alertConfig.cooldownMinutes`, default 60).
- Quiet hours per tenant timezone (`alertConfig.quietHours`: days/start/end/enabled). Alerts are queued (deferred) during quiet hours, but **hot leads and explicit human requests bypass** quiet hours when `bypassQuietHoursForUrgent` is true.

**Delivery abstraction & fallback** (`notifications` module)
- Channels: `whatsapp` (to agent number), `email` (SMTP, any provider), `log` (dev). Per-tenant `channelPreferences` and fallback order; skipped channels (e.g. no contact, closed window without template) fall through to the next; `log` is the final safety fallback.
- **WhatsApp agent alert logic:** if the agent’s number is inside the 24-hour customer-service window (tracked as a conversation/contact), send **free-form** text. If outside the window, send the **configured approved template** (`alertConfig.whatsappTemplate.name/language`) with parameters. If outside the window and **no template configured**, the WhatsApp channel is **skipped with reason recorded** and delivery falls back to the next channel. Template name/language/params are never hardcoded.
- **Reliability:** every alert is persisted in `notifications` with `status` (`queued|sent|failed|skipped`), `attempts`, `lastError/skipReason`, payload and timestamps. Delivery runs via BullMQ queue `notifications` with retries/backoff. Delivery failures are isolated and **never affect the customer-facing reply flow**.

**Alert content (scannable, PII-aware)**
- Who (name or **masked** number), what they want (purpose, area, bedrooms, budget), timeline, why hot/reason, last customer message gist, and a `wa.me` deep link to open the customer chat. Phone numbers are masked in logs.

**Agent actions (admin API, guarded)**
- `GET /tenants/:tenantId/leads?status=&score=&date/from=&to=&language=` — list leads.
- `GET /tenants/:tenantId/leads/:leadId` — lead with notes and conversation timeline.
- `PATCH /tenants/:tenantId/leads/:leadId/status` body `{ "status": "new|contacted|viewing_booked|won|lost|spam" }`.
- `POST /tenants/:tenantId/leads/:leadId/notes` body `{ "body": "..." }`.
- `POST /tenants/:tenantId/conversations/:conversationId/resume` — resume bot for a handed-off conversation (existing).
- `POST /tenants/:tenantId/handoffs/:handoffId/close` — close/resolve a handoff.

**Optional agent WhatsApp command (tenant flag, default off)**: if `alertConfig.agentWhatsAppCommandsEnabled` is true and the agent’s configured WhatsApp number sends `resume` or `استئناف`, the most recent open handoff/conversation is resumed. Disabled by default.

### WhatsApp template setup guide (agent alerts)

Business-initiated WhatsApp messages to the agent outside the 24-hour window **require an approved template**. Create and get approval in **Meta WhatsApp Manager → Message templates**.

- **Suggested name:** `murshid_lead_alert` (set in `alertConfig.whatsappTemplate.name`)
- **Category:** Utility (recommended) / Marketing as applicable to your use case
- **Language:** e.g. `en_US` (must match `alertConfig.whatsappTemplate.language`)
- **Header:** none (or text) — keep simple
- **Body (exact text to submit for approval):**

```
Murshid lead alert
Customer: {{1}}
Request: {{2}}
Budget: {{3}} | Area: {{4}}
Timeline: {{5}}
Why: {{6}}
Reply in WhatsApp to follow up with the customer.
```

- **Parameters (ordered, body):**
  1. `{{1}}` — who: customer name or masked number
  2. `{{2}}` — what: intent/purpose, bedrooms/type, area summary
  3. `{{3}}` — budget (amount + currency) or `—`
  4. `{{4}}` — area or `—`
  5. `{{5}}` — timeline or `—`
  6. `{{6}}` — short reason/summary (why hot or handoff reason)

- **Footer:** optional `Murshid by Massar Agency`
- **Buttons:** optional URL button to your admin dashboard (not required). A `wa.me` deep link to the customer chat is included in free-form alerts; template parameters are plain text.

After approval, configure per tenant: `alertConfig.whatsappTemplate = { "name": "murshid_lead_alert", "language": "en_US" }`. If not configured and the agent window is closed, the system records `outside_window_no_template` and falls back to email/log.

### Privacy, retention & deletion

- **Retention (per-tenant, `retentionConfig`):** `messageDays` (redacts message bodies older than N days), `leadDays` (deletes leads older than N days). A scheduled cleanup job runs daily (BullMQ repeatable).
- **Delete customer data:** `DELETE /tenants/:tenantId/customers/:phone/data` — deletes tenant-scoped conversations, messages, leads, notes, handoffs and notifications for that customer phone. Phones masked in logs.
- **PII:** phone numbers/names treated as personal data; logs mask phone numbers and never include secrets/tokens.

### Metrics (guarded read endpoints)

- `GET /tenants/:tenantId/metrics/leads` — leads by `status` and by `score`
- `GET /tenants/:tenantId/metrics/hot-leads-per-day?days=30`
- `GET /tenants/:tenantId/metrics/handoff-rate`
- `GET /tenants/:tenantId/metrics/time-to-first-alert`
- `GET /tenants/:tenantId/metrics/delivery-success-rate`

## Manual delivery test steps (WhatsApp & email)

**I did not run live WhatsApp or email delivery in this environment.** To verify end-to-end:

**Prerequisites (env vars)**
- Core: `DATABASE_URL`, `REDIS_URL`, `ENCRYPTION_KEY`, `ADMIN_API_KEY`
- WhatsApp: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_API_VERSION` (default `v23.0`), `GRAPH_API_BASE_URL` (default Meta Graph)
- Email (SMTP, any free provider e.g. Mailtrap/Resend SMTP/Gmail app password): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE`
- Per-tenant config (`tenants.alert_config`): `agent.whatsappNumber`, `agent.email`, `channelPreferences`, `whatsappTemplate` (name/language) once approved.

**Steps**
1. Start stack and migrate: `docker compose --profile dev up --build -d` (or local DB/Redis + `pnpm prisma migrate deploy`).
2. Seed tenant and store WhatsApp credentials: `pnpm prisma db seed && pnpm ts-node scripts/set-channel-credentials.ts --tenant <slug> --phone-number-id <id> --access-token <token>`.
3. Configure tenant `alert_config` (SQL or admin tooling) with agent contacts, `channelPreferences` `["whatsapp","email","log"]`, and approved `whatsappTemplate` for out-of-window tests.
4. **Email test:** trigger a handoff or hot lead (send a qualifying conversation via webhook replay: `node scripts/replay-webhook.mjs --fixture test/fixtures/whatsapp-text.json` after adjusting fixture/tenant mapping) and confirm an email arrives and a `notifications` row becomes `sent` for channel `email` (or fallback): `SELECT id,channel,trigger,status,attempts,skip_reason,last_error FROM notifications ORDER BY created_at DESC;`
5. **WhatsApp in-window test:** have the agent send any message to the business number first (opens 24h window), then trigger an alert; expect a free-form WhatsApp alert and `notifications.status='sent'`, channel `whatsapp`.
6. **WhatsApp out-of-window/template test:** ensure agent window is closed (>24h since agent inbound), ensure `whatsappTemplate` is configured/approved, trigger an alert; expect template delivery. Remove template config and repeat to confirm `skipped` reason `outside_window_no_template` and fallback to next channel.
7. **Local (no Meta/email) replay:** `pnpm ts-node scripts/replay-hot-lead-alert.ts` prints rendered alert text and a queued log-channel notification record.

## What is deliberately NOT implemented yet

- **Media download + voice transcription** (media-only turns ask the customer to type or hand off per policy).
- **Real Graph template send variations beyond basic body params** (template component structure may need adjustment per approved template).
- **Agent WhatsApp command context**: resume/استئناف resumes the most recent open handoff (no per-alert reply threading).
- Dashboard/UI, raw payload offloading, Instagram/Facebook connectors.


## Owner dashboard (`dashboard/`)

A separate Next.js (App Router, TypeScript strict, Tailwind, shadcn/ui, Recharts) operator dashboard for Massar Agency lives in [`dashboard/`](dashboard/). It is bilingual (English/Arabic with RTL), supports light/dark themes, and shows real backend data only (no hardcoded numbers; empty/loading/error states everywhere). Inbox and overview views poll for live updates.

**Security model:** the NestJS `ADMIN_API_KEY` is used **server-side only** (server components / route handlers / server actions) and is never sent to the browser. Operator login uses credentials from environment variables with **bcrypt-hashed password comparison**, an **httpOnly signed session cookie** (JWT/HMAC), **login rate limiting**, **CSRF protection** on mutations, and secure headers. The dashboard fails closed if required environment variables are missing. Phone numbers are masked by default with an explicit operator reveal action.

> **Important:** do **not** deploy this dashboard publicly until the backend has proper per-user authentication/authorization and the API is not exposed to untrusted networks. The current model is a single-operator admin key + operator login intended for trusted/local use.

### Dashboard environment (`dashboard/.env.local`)

Copy `dashboard/.env.example` to `dashboard/.env.local` and fill:

| Variable | Purpose |
|---|---|
| `BACKEND_URL` | NestJS API base URL reachable from the dashboard server (e.g. `http://localhost:3000`) |
| `ADMIN_API_KEY` | Same value as backend `ADMIN_API_KEY` (server-side only) |
| `OPERATOR_USERNAME` | Operator login username |
| `OPERATOR_PASSWORD_HASH` | Bcrypt hash of the operator password (e.g. `node -e "require('bcryptjs').hash('your-password',12).then(console.log)"` run from `dashboard/`) |
| `SESSION_SECRET` | Secret for signing the httpOnly session cookie (min 32 chars) |

### Run locally

```bash
# install dashboard deps once
pnpm --dir dashboard install

# terminal 1 (or use dev:all): backend
pnpm dev:backend

# terminal 2: dashboard
pnpm dev:dashboard

# single command to run backend and dashboard together
pnpm dev:all
```

Dashboard: http://localhost:3001 (Next.js default) when port 3000 is used by the backend — set `PORT=3001` for the dashboard dev server if needed (`PORT=3001 pnpm dev:dashboard`), or run backend on a different port. The backend must be running and reachable at `BACKEND_URL` with a valid `ADMIN_API_KEY`.

**P0 pages:** login, clients overview, tenant overview (metric cards + charts), leads table with filters and lead detail (timeline, status change, notes), handoff inbox with resume/close actions, conversation transcript viewer, AI cost & usage. **P1 placeholders** (listings import UI, tenant settings editor, privacy delete flow) are present in navigation but not enabled until P0 is fully verified.

