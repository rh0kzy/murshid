# Design — Dubai/Gulf Real-Estate WhatsApp Pilot (first paying client by 31/12/2026)

Date: 2026-12-05 · Status: approved by Aymen Belkadi (approach + offer, 2026-12-05) · Builder check: pending

## 1. Intent and why

Aymen Belkadi, solo full-stack + AI engineer, needs **at least one paying client with money received by 31/12/2026 23:59**, selling worldwide from Algeria, with **0 budget** (no ads, no paid hosting or tools), payment by USD bank transfer to his USD bank account (RedotPay Visa is his spending card, not a client payment rail), and assets he already owns: PC, OpenCode subscription, MausBot teams, and existing code in `/home/aymen/Projects` — principally `murshid` (WhatsApp AI assistant SaaS built for real-estate agents, multi-tenant, grounded reply engine, hot-lead alerts), `Google-Maps-Scrapper` (contains a 477-contact Dubai property list), and `EstateFlow` (local-first Electron CRM).

Success is defined as a **cleared USD bank transfer**, not signups, replies, or a verbal yes.

## 2. Goals, non-goals, anti-goals

**Goals**
- One cleared deposit by 31/12/2026 for a productized, done-for-you WhatsApp speed-to-lead pilot, delivered on the client's own Meta/Google/LLM accounts at 0 hosting cost to Aymen.
- A reusable sales motion (list → manual outreach → free Loom audit → call → deposit) that can be re-skinned to niche #2 if the pivot trigger fires.

**Non-goals**
- No self-serve SaaS, no public signup, no billing system, no per-client custom code beyond tenant configuration.
- No parallel builds for other niches before the 16/12 pivot decision.
- No full EstateFlow/CRM integration in the pilot (month-2 upsell only).

**Anti-goals (failure even if "the product works")**
- Ending December with a prettier product and zero customer conversations.
- Selling a public-number go-live date before live Meta delivery is verified end-to-end.
- Reselling scraped Google Maps data (terms risk) or automated WhatsApp blasting (ban/policy risk).

## 3. Constraints

- ~26 days from 05/12/2026; sellable demo slice live in ≤7 days, outreach starts in parallel on day 1–2.
- 0 budget: free tiers only for Aymen (landing/demo); all production costs (Meta conversation fees, LLM key, hosting) sit on client-owned accounts, agreed in writing before work starts.
- `murshid` README states **live Meta message delivery is not verified**; a Gemini free-provider call was verified, Ollama embeddings and end-to-end latency were not. Nothing is promised to a prospect until Day-0 verification passes.
- LLM data policy: real tenant data must not go to "may-train" free providers without a signed clause (`ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS` stays off by default). Default: client-funded private-policy provider with a per-day cost cap already present in tenant config.
- WhatsApp number migration: agencies on the WhatsApp Business App may be blocked from moving their public number to Cloud API. Default: pilot on a test/new number if migration is blocked; validate with prospect #1 before deposit.
- Hosting: a PC tunnel is demo-only, never sold as production. Default assumption is a free always-on VM (e.g. Oracle Cloud Always Free; signup may require a card); fallback written into the contract is the client's own VPS/n8n.
- Outreach legality/etiquette: manual 1-to-1 contact only to business numbers/emails the business publishes for customers; sender identified; opt-out honored and suppressed forever; max 3 touches per prospect; business-hours sending; no automated blasting through WhatsApp.

## 4. Approaches considered

1. **Chosen — Dubai/Gulf boutique real-estate agencies (5–30 agents), WhatsApp speed-to-lead pilot on `murshid`.** Why: the only niche where all three assets already exist (murshid is purpose-built for this buyer — planner-estimated ~75% reuse, unverified in-repo; 477-row Dubai list already scraped; EstateFlow as zero-hosting upsell). Agencies already pay for portal leads (Bayut/Property Finder), so slow first response has a measurable money cost; one extra closing (AED 20k+) repays the pilot many times; the broker-owner decides alone in one call; UAE stays active over the Christmas week. Zero schema changes: reuse murshid tables (`tenants`, `tenant_channels`, `listings`, `conversations`, `messages`, `leads`, `handoffs`, `notifications`, `usage_logs`) and tenant JSON config.
2. **Appointment businesses (dental/physio/medspa/salons) — 24/7 booking/no-show desk.** Strong second: same outreach motion, FAQ-chunk KB swap in murshid (~50% reuse), $297 first-client price. Rejected as primary because it needs a KB/calendar re-skin, carries patient-data trust friction on the first close, and tickets lower. **Pre-committed pivot** if the kill trigger fires (see §7).
3. **Lead-research service for SEO/web agencies (MausBot Founder Bot's pick, $49/100 prospects).** Rejected as primary: the sellable asset would be resold prospect data — the exact Google Maps terms risk Founder Bot itself flagged. The existing Dubai list is therefore used only for personal manual prospecting, never resold. Its pipeline/enrichment workflow remains a possible later, compliant-source product.
4. **Self-serve SaaS / marketplace listing first.** Rejected: with 0 budget and no audience, signup-based models cannot be relied on to produce one paying client in 26 days.

Distribution decided alongside: direct manual outreach primary (WhatsApp to published business numbers + LinkedIn to broker-owners + same-day email to published `info@` addresses); parallel low-effort channels adopted from MausBot Partnerships Desk — one Contra listing and referral pitches to automation agencies at 15–20% of collected fees, paid only after Aymen is paid. Formal partner programs (Shopify Partner $19 fee, Zapier/Meta approvals) are out of scope for December.

## 5. The offer (as approved)

**"30-Second Lead Response Pilot" for boutique Dubai/Gulf agencies** — connected to the agency's own WhatsApp number (test/new number if migration is blocked), replies to property inquiries grounded only in the agency's imported listings, qualifies buy/rent · area · budget · timeline, books no-show-safe follow-ups per approved scripts, and instantly alerts the agent on hot leads or low confidence (human handoff). Owner keeps number, data, and leads; everything runs on client accounts.

**Price:** founding pilot **$497 total — $249 deposit now, $248 at go-live — then monthly care**. Pre-authorized fallback on a price objection during the call: $297 total, still upfront-gated. Normal list price after the founding pilot: higher (planner's reference: $1,497 setup + $199/mo); exact normal price is a builder/user call after first payment, not before. USD bank transfer only (invoice in USD with Provider's bank details); work on a public number starts only after the deposit shows as credited and available and Meta access exists.

**Pilot scope (frozen): ≤50 listings imported, AR/EN/FR grounded replies, qualification fields, hot-lead/low-confidence agent alerts (`murshid_lead_alert` template submitted day 1 of pilot, email/log fallback documented), demo scripts. Explicitly cut:** Instagram/Facebook channels, voice-note transcription, payments, viewing-calendar sync, dashboard redesign, EstateFlow sync API, self-serve signup.

**Commercial contract (signed/emailed before work):** client-owned accounts (Meta app/provider, LLM key, hosting), pass-through costs on client, `PilotAgreement` basics (kbSource, approvedScriptsBy, agentAlertContact, startDate, go-live deadline = access + 7 days, refund trigger = "not live by deadline due to provider", exclusions, async support SLA 48h / 24h in go-live week). No guarantee of bookings/sales — guarantee is response-time and go-live mechanics only. Demo recordings use the fictional demo tenant and are labelled fictional; no invented metrics, ever.

## 6. Day-0 verification gate (blocks all selling claims)

Run and record output in a sales log before the first outreach claims a demo:
1. In `murshid/`: `pnpm test`, `pnpm scenarios:reply`, `pnpm ts-node scripts/replay-hot-lead-alert.ts` — all exit 0.
2. Test-number end-to-end: inbound AR + EN message → grounded reply or handoff; agent alert reaches `notifications.status='sent'`.
3. Wrong-price probe: ask the demo bot for a price/reference not in the KB → draft discarded, human handoff, no invented number.
4. Spot-check 20 phone/email rows of `dubai_contact_list.csv` against public listings (still valid business contacts).
5. Payment rail: confirm the USD bank account can receive an international USD transfer (SWIFT/IBAN details correct, fees shown, how long until funds are available) with a small test transfer, or have the bank confirm the details in writing; record the result, or name the fallback rail in the agreement before outreach.
6. Confirm the free always-on webhook host path (VM signup) or contractually default to client-hosted VPS/n8n.

## 7. Funnel targets and pre-committed pivots

- List: filter the 477 Dubai data rows (406 with phone+website before any franchise exclusion) to phone-present, website-present, non-franchise → ranked cap of 200 targets (builder-check settlement M1/M2, §11), scored in an outreach log (`name, phone, email, website, personalizationLine, channel, touchDates, reply, callBooked, nextAction`).
- Volume: 40–60 manual WhatsApp touches/day (ramped, varied copy, one personalization line each) + same-day email; follow-ups at day +2 / +5, max 3 touches. Planning math: ≥300 touches → 6–12% replies → ≥8 calls → target deposit by ~15/12. **Below 300 touches or 8 calls, December is guessing, not selling.**
- **11/12:** <8 replies from 150+ touches = message/list failure — fix first line and filter same day; do not add features.
- **16/12 pivot trigger:** <1 deposit after ≥300 touches + ≥8 calls → stop, re-skin murshid to niche #2 (Gulf clinics/salons, FAQ KB + calendar/reminders) with the same motion; the December assets (demo, scripts, lists) carry over.
- **18/12:** calls but no deposit = trust/price blocker — deploy the $297 fallback and/or a paid audit credited to the pilot.
- **22/12 emergency:** $99 one-week old-lead revival sprint offer to the same audience (smallest possible "yes").
- **30/12 morning:** last invoices out; 31/12 goal = payment cleared, not promised.

## 8. Risks and rollback

- **Live Meta delivery unverified** → sell test-number-live first; public go-live promised only after webhook + template approval exist; rollback channel = email/log alerts (already built).
- **Template approval lag** → submit day 1 of pilot; contract defines go-live as "bot live + alerts delivered via any configured channel."
- **Number flagging from outreach** → published numbers only, ramped volume, opt-out line; rollback = 48h WhatsApp pause, email/IG only.
- **Free hosting fragility** → tenant data persists in Postgres, but queue/in-flight state lives in Redis/BullMQ on the same host (builder-check correction, §11): repointing the Meta callback preserves tenant data, in-flight jobs may be lost. Back up `ENCRYPTION_KEY` with the DB — losing it makes stored channel credentials undecryptable.
- **LLM provider swap** → env-only provider change + re-embed job exists; budget 1 day.
- **Scope creep** → exclusions + 2 revision rounds + async SLA are contract terms; pilot ends day 14 with data export, client keeps everything.

## 9. What is left to the builder

- Day-0 results decide three defaults: (a) webhook host (free VM vs client VPS), (b) number path (migration vs test/new number), (c) LLM provider for the first real tenant (client-funded private-policy provider + daily cap). Settling these from Day-0 evidence does not change what gets built.
- Demo polish is config/data only (`prisma/seed.ts`, demo scripts, `docs/demo-script.md`): a 45–60s recording per prospect reloaded with their top-5 listings (≤10 min prep). Code edits, if unavoidable, are restricted to `murshid/src/reply/prompts/*` under one owner.
- Sales kit lives outside the repos: `sales-pilot/` folder at workspace root (pilot agreement, USD invoice template (bank details), 3-touch scripts, objection one-pagers) plus the outreach log CSV — zero merge risk with murshid.
- Acceptance is the planner's table: tests green, wrong-price handoff proven, ≥300 logged touches by 16/12 or pivot fires, $249 deposit received by 31/12 23:59, client live on own accounts at $0 hosting cost to Aymen, testimonial numbers from DB metrics only.

## 10. Open questions for the human (non-blocking defaults in parentheses)

1. Sending domain for cold email — do you have one? (Default: no — WhatsApp/LinkedIn first, published `info@` emails second; domain only after first payment.)
2. USD bank-transfer receiving from UAE confirmed? (Default: Day-0 small test transfer decides; fallback rail named in agreement if it fails.)

## 11. Builder-check amendments (2026-12-05, supersede earlier text where they conflict)

Verdict of the fresh builder-check: blocked on six human decisions (T1–T7, carried to §10's owner in one message); everything below is either a factual correction or a MINOR settlement made by the builder and marked as such.

**Corrections**
- The Dubai CSV has 477 data rows + header (406 rows with phone+website), not 478 contacts; "~200 targets" is a ranked cap after filtering, not a filter output.
- "Notifications sent" evidence: the replay script only writes `notifications.status='queued'` on channel `log` and sends nothing — exit 0 is not delivery. Delivery evidence = `messages.delivery_status` from Meta status webhooks, plus the alert channel actually configured (agent opens the 24h window first, or email channel). A `log` row stuck at `queued` is a fail, not a pass.
- "~75% reusable" is a planner estimate, unverifiable in-repo; treat as directional only.
- The doc omitted the `lead_notes` table; it exists in the schema. No pilot impact.
- Hosting rollback corrected in §8: queue state is not stateless.

**Sequencing fix (resolves the Day-0 vs day-1 contradiction)**
- Outreach may start after the *local* gate passes: tests/scenarios green with a reachable provider (note `scenarios:reply` and `demo:embed` need that provider — fake-provider green alone is not a pass), wrong-price probe passed, 20-row spot-check done, generic master Loom recorded. No prospect-facing claim about live Meta delivery, response-time numbers, or go-live dates until the test-number end-to-end, payment-rail test, and hosting path pass.
- The "30-Second" name is an internal working title. Numeric response-time promises stay out of prospect copy and the contract until measured on the test number (latency was never measured in-repo); the contract guarantees measured mechanics (first-reply time from logs, go-live deadline), not the brand number.

**MINOR settlements (builder's calls)**
- M1/M2 List filter: normalize phones to E.164, dedupe by phone, require non-empty website, manual franchise blocklist by name (CSV `place_type` is French free text, unusable as a filter), rank by `reviews_count` desc, cap at top 200. Authoritative input file: `dubai_contact_list.csv`; filter script + output live in `sales-pilot/`, suppression list kept there permanently.
- M3 Touch counting: max 3 touches per prospect **across all channels combined** (initial + day+2 + day+5); "≥300 touches" counts events, unique prospects reported separately.
- M4 Spot-check: every ~24th row (20 rows); valid = website resolves, business name matches, agency still trading.
- M5 Wrong-price probe: add one FR inbound (scope is AR/EN/FR); probe with an invented price (e.g. AED 9,999,999) absent from the KB; record handoff ID + transcript in `sales-pilot/day0-log.md`.
- M7 Volume vs personalization: cold touches use one generic master Loom; per-prospect top-5-listings reload only for replies/booked calls (40–60 personalized preps/day is impossible solo).
- M8 Call booking: propose concrete slots in-message (no Calendly dependency); a "call" counts when a time is confirmed and ≥10 min is held; logged in the outreach CSV.
- M9 Outreach language: English primary for Dubai outreach; Arabic line optional; French is product scope, not outreach copy.
- M10 SLA clock: GST (Asia/Dubai), UAE Sat–Sun weekend, support window 09:00–19:00 GST written into the agreement draft (Aymen to confirm actual Christmas-week availability — T9).
- M11 Pilot clock: day 14 runs from go-live; exit export = CSV of listings/leads/conversations + tenant JSON config.
- M12 No landing page: Loom link + Contra listing only; avoids extra hosting and a domain dependency.
- M13 Personalization line: from `reviews_count`/website for top-ranked prospects only; templated first line for the rest.
- M14 Evidence pack (acceptance): bank transfer reference/credit advice + available-balance statement screenshot (redacted), DB query outputs pinned to the client tenant slug (never the demo tenant), `sales-pilot/day0-log.md`. "Cleared" means available balance, not pending.

**Pivot-scope settlement (T10, builder's call pending Aymen's confirmation)**
- The 16/12 pivot to clinics/salons is follow-up/reminder messages + a manual booking link only. No calendar integration is promised (murshid has a `viewing_booked` lead status, no calendar) — consistent with the §5 cuts.
