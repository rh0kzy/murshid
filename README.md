# Murshid

WhatsApp AI assistant for real estate agents — built by **Massar Agency** as a multi-tenant SaaS.
Murshid answers property inquiries on WhatsApp (Instagram and Facebook later) in **Arabic, English and French**, qualifies buyers, and alerts the human agent when a lead is hot or when the bot is not confident.

**Status: foundation only.** This repo contains the architecture, data model, and module skeletons — no business logic yet (every decision point is marked with a `TODO(<area>)`).

---

## Architecture overview

One codebase serves many agencies (**tenants**). Each agency is configured with **data, not code**: languages, tone, opening hours, escalation rules and connected channels all live in the `tenants` / `tenant_channels` tables. The LLM (Mistral) sits behind an interface so it can be swapped without touching call sites.

### Invariants

1. **Multi-tenancy from day one** — every business table carries `tenant_id`; every service method takes the tenant id explicitly. There is no API to query across tenants.
2. **Webhooks acknowledge immediately** — the handler validates the envelope, pushes the raw payload to a BullMQ queue, and returns HTTP 200 in milliseconds. All heavy work (dedupe, transcription, retrieval, LLM) happens in workers.
3. **No secrets in the repo** — environment variables are validated at startup with zod; the process exits with a readable error if anything is missing. `.env.example` documents every variable.
4. **Free-tier friendly** — nothing here requires paid services. Mistral's free tier is the only external dependency and it is stubbed.
5. **Data-driven configuration** — threshold (e.g. low-confidence handoff), languages, hours, escalation rules are tenant columns, not constants.

### Message flow

```
                       ┌──────────────────────────── Docker Compose ────────────────────────────┐
                       │                                                                        │
 WhatsApp/IG/FB        │  ┌──────────┐   enqueue    ┌──────────┐   consume    ┌──────────────┐  │
 ───────────────►  POST /webhooks/:channel ──►  BullMQ "inbound"  ──►  Pipeline           │  │
                       │  │ (ack 200 │               │  Redis      │              │ orchestrator │  │
                       │  └──────────┘               └──────────┘              └──────┬───────┘  │
                       │        │                                       ordered steps:          │
                       │        │ resolve tenant                        1. dedupe              │
                       │        ▼         (TODO)                       2. language detection  │
                       │  ┌──────────────┐                             3. voice transcription │
                       │  │ PostgreSQL   │◄──── conversations, messages, leads, handoffs, ────┤
                       │  │ + pgvector   │      usage logs (all tenant-scoped)                │
                       │  └──────────────┘                             4. sentiment           │
                       │                                                5. retrieval (RAG)    │
                       │  ┌──────────────┐                             6. confidence check    │
                       │  │ Mistral API  │◄──── reply generation, embeddings (interface,      │
                       │  └──────────────┘      swappable)             7. reply ──or── handoff│
                       └────────────────────────────────────────────────────────────────────────┘
```

The pipeline steps are skeletons: `NotImplementedError` stops a run gracefully (the queue job succeeds) until the step is implemented.

### Folder layout

```
src/
  main.ts                  # bootstrap: env validation → Nest → listen
  app.module.ts            # module graph + correlation middleware
  common/                  # Prisma client, correlation ids (ALS), pino logger
  config/                  # zod-validated environment (ENV token, fail-fast)
  queue/                   # BullMQ: REDIS_CONNECTION, inbound producer + consumer
  webhooks/                # GET verify + POST receive (ack-and-enqueue)
  channels/                # ChannelConnector interface + whatsapp/instagram/facebook stubs
  tenants/                 # tenant resolution (channel account ref → tenant)
  pipeline/                # ordered steps: dedupe, language, transcription, sentiment,
                           #   retrieval, confidence, reply-or-handoff
  knowledge/               # listings KB: embeddings + tenant-scoped vector search
  llm/                     # LlmProvider interface + MistralProvider stub + factory
  conversations/           # threads and messages
  leads/                   # qualification fields, cold/warm/hot
  handoff/                 # agent alerts
  usage/                   # token/conversation accounting per tenant
  health/                  # /healthz (liveness), /healthz/ready (DB + Redis)
prisma/
  schema.prisma            # multi-tenant schema (see "Data model")
  migrations/              # 1: tables, 2: pgvector extension + vector column (raw SQL)
  seed.ts                  # demo agency + 6 fake listings
```

### Data model (highlights)

| Table | Purpose | Notable |
|---|---|---|
| `tenants` | agency config | languages, tone, opening hours, escalation rules (JSON) |
| `tenant_channels` | connected channels | unique `(channel, external_account_ref)` → tenant resolution; unique `(tenant_id, channel)` |
| `listings` | knowledge base source | price/currency, area, bedrooms, size, status, viewing availability, payment plan notes, portal/photo link. `embedding vector(1024)` added by raw SQL migration (Prisma has no native vector type — accessed only via `$queryRaw`) with an **HNSW index** (`vector_cosine_ops`) |
| `conversations` | one thread per (tenant, channel, contact) | unique on that triple |
| `messages` | inbound/outbound messages | `UNIQUE(provider_message_id)` = dedupe key; language, sentiment, direction, `raw_payload_ref` |
| `leads` | qualification | buy/rent, budget range, area, bedrooms, property type, timeline, investor flag, name, phone, `cold/warm/hot` |
| `handoffs` | agent alerts | reason (`low_confidence`, `hot_lead`, …), open/acknowledged/resolved |
| `usage_logs` | metering | tokens in/out, model, cost estimate — per tenant |

Indexes: `tenant_id` on every business table, plus lookup indexes (`tenant_id, purpose, status`, `tenant_id, area`, `tenant_id, status`, `tenant_id, created_at`).

### Key decisions

- **Raw SQL migration for pgvector** — Prisma doesn't model `vector` columns; the column lives outside `schema.prisma` and is only touched through `$queryRaw` in the knowledge module. `mistral-embed` returns 1024 dimensions, so the column is `vector(1024)`; changing the embedding model requires a new migration.
- **Vector column excluded from Prisma client** — keeps generated types clean and makes every vector operation explicit and auditable.
- **Tenant resolution via channel account ref** — the webhook will map `(channel, external_account_ref)` → tenant using a unique index (O(1)), so routing is data-driven. Until channel parsing lands, jobs carry `tenantId: null`.
- **zod over Joi** — typed env object, no extra parsing layer; empty strings from `.env` are treated as unset.
- **`noUncheckedIndexedAccess` + strict mode** — the whole codebase compiles under the strictest practical TS settings.

## Running locally

Requirements: Docker, pnpm (Node ≥ 22 — `mise.toml` pins Node 22 for this project).

```bash
cp .env.example .env          # local defaults work as-is
docker compose --profile dev up --build -d
```

That single command starts PostgreSQL (pgvector image) + Redis, builds the app image, applies migrations, seeds the demo agency, and boots the API with the queue consumer. All three services have healthchecks.

```bash
curl http://localhost:3000/healthz          # {"status":"ok"}
curl http://localhost:3000/healthz/ready    # {"status":"ok","checks":{"db":true,"redis":true}}
```

Alternatively, run the app on the host against containerized infra:

```bash
docker compose up -d postgres redis
pnpm install
pnpm prisma migrate deploy
pnpm prisma db seed
pnpm dev          # tsc-watch, http://localhost:3000
```

### Useful commands

| Command | What it does |
|---|---|
| `pnpm build` | type-check + compile to `dist/` |
| `pnpm test` | unit tests (env validation, pipeline runner, channel registry) |
| `pnpm lint` / `pnpm format` | ESLint / Prettier |
| `pnpm prisma migrate deploy` | apply migrations (containerized app does this on boot) |
| `pnpm prisma db seed` | idempotent demo seed |
| `docker compose down -v` | tear down including the data volume |

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | no (default `development`) | `production` requires `MISTRAL_API_KEY` |
| `PORT` | no (default `3000`) | |
| `LOG_LEVEL` | no (default `info`) | pino levels |
| `DATABASE_URL` | **yes** | PostgreSQL connection string |
| `REDIS_URL` | **yes** | Redis connection string |
| `LLM_PROVIDER` | no (default `mistral`) | only `mistral` exists today |
| `MISTRAL_API_KEY` | required in production | optional in dev: LLM call sites are stubs |
| `MISTRAL_MODEL` | no (default `mistral-small-latest`) | |
| `EMBEDDING_MODEL` | no (default `mistral-embed`) | 1024 dims — matches the vector column |
| `WHATSAPP_VERIFY_TOKEN` | no (until WhatsApp wiring) | Meta hub verification |

Never commit `.env`. Real channel credentials will live encrypted at rest (TODO in `tenants`).

## What is deliberately NOT implemented yet

WhatsApp payload parsing and sending, RAG retrieval, reply generation, transcription, sentiment, dedupe writes, lead scoring, agent notifications. Each lives behind a typed interface with `TODO(<area>)` markers:

- `channels/*` — provider connectors
- `pipeline/steps/*` — the seven ordered steps
- `llm/mistral.provider.ts` — Mistral implementation (add `@mistralai/mistralai`, map usage tokens)
- `knowledge/knowledge.service.ts` — embedding writes + `$queryRaw` vector search
- `conversations|leads|handoff|usage` — persistence behind the webhook pipeline
