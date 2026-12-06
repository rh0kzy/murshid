# Dubai Real-Estate WhatsApp Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get one cleared USD bank-transfer deposit by 31/12/2026 23:59 for a done-for-you WhatsApp speed-to-lead pilot for a Dubai boutique real-estate agency, delivered on the client's own Meta/LLM accounts reusing `murshid`, at $0 hosting cost to Aymen.

**Architecture:** No new product code by default. This plan verifies the existing `murshid` engine end-to-end locally, filters the already-scraped 477-row Dubai list into a ranked 200-target outreach list, builds a small commercial kit outside the repos (`sales-pilot/`), then runs a manual outreach → free Loom audit → call → deposit motion with pre-committed pivot dates. Code edits in `murshid/` are allowed only inside `src/reply/prompts/*` if the Day-0 gate fails there, under one owner.

**Tech Stack:** NestJS 11 / TypeScript / Jest 30 / ts-node scripts (murshid), Python 3 stdlib only (`csv`, `re`, `unittest` — no new dependencies) for list filtering in `sales-pilot/`, USD bank-transfer invoices, Meta WhatsApp Cloud API (test number first), client-funded Mistral for real tenants.

**Spec:** `docs/superpowers/specs/2026-12-05-dubai-real-estate-pilot-design.md` (including §11 builder-check amendments, which supersede earlier text where they conflict)

## Global Constraints

- Deadline: money received by **31/12/2026 23:59**; "cleared" = funds credited and available in the USD bank account, never pending.
- Budget: **$0** for Aymen — no ads, no paid hosting/tools; production costs (Meta fees, LLM key, hosting) on client-owned accounts, written into the agreement before work.
- Price: founding pilot **$497 total = $249 deposit now + $248 at go-live**; pre-authorized fallback on a price objection: **$297 total** split $149 + $148; founding monthly care **$149/mo**, cancel any time after pilot.
- Refund default: deposit 100% refunded if not live by access+7 days for provider reasons; pilot fee non-refundable after go-live.
- Zero schema changes in murshid for pilots; reuse `tenants`, `tenant_channels`, `listings`, `conversations`, `messages`, `leads`, `handoffs`, `notifications`, `usage_logs`, `lead_notes`.
- No prospect-facing claim about live Meta delivery, numeric response times, or go-live dates until the Task 6 gate passes; "30-Second" is an internal working title only.
- Real tenant data never on a may-train free provider (`ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS` stays off); client-funded private provider + `reply_config.maxCostUsdPerDay` cap (pilot default $5/day).
- Outreach: manual 1-to-1 only, permission-first (LinkedIn/published business email first; WhatsApp only after the prospect opt-ins to WhatsApp follow-up — a published number is not marketing opt-in), sender identified, opt-out honored and suppressed forever, max 3 touches per prospect across all channels, business hours GST, never automated WhatsApp blasting, never rotate numbers to evade feedback, never resell the scraped list.
- Support window in agreement: 09:00–19:00 GST (Asia/Dubai), UAE Sat–Sun weekend; pilot clock = go-live + 14 days.
- No git commits in this plan unless Aymen explicitly asks (sales-pilot lives outside any repo by design; murshid stays on `main`).

## Review Focus

- **Invented price/reference in a reply** — a reasonable prospect expects the bot to hand off instead of quoting a number not in their listings; pinned by Task 2's wrong-price probe.
- **Alert mistaken for delivered** — a `notifications` row at `queued`/`log` looks like success but sends nothing; pinned by Task 6 requiring `messages.delivery_status` evidence.
- **Pending bank transfer mistaken for cleared money** — incoming wires can sit uncredited; pinned by Task 8 requiring transfer reference + available-balance evidence.
- **Number migration lockout** — an agency on the WhatsApp Business App can lose app access when its number moves to Cloud API; pinned by Task 6's test/new-number default before any public-number promise.
- **Outreach ban/legal exposure** — automated or bulk sends from one number trigger bans and ToS risk; pinned by Task 7's manual, ramped, opt-out-logged cadence with a suppression list.

---

## File Structure

- Create: `/home/aymen/Projects/sales-pilot/day0-log.md` — single evidence log for every Day-0 command, probe transcript, spot-check row, and gate decision (outside all repos, zero merge risk).
- Create: `/home/aymen/Projects/sales-pilot/filter_list.py` — stdlib-only filter: E.164-normalize `+971 …` phones, dedupe by phone, require phone+website, manual franchise blocklist by name, rank by `reviews_count` desc, cap 200.
- Create: `/home/aymen/Projects/sales-pilot/test_filter_list.py` — `unittest` tests for normalization/dedupe/rank/cap/blocklist.
- Create: `/home/aymen/Projects/sales-pilot/filtered_targets.csv` — 200 ranked targets with columns `name,phone,email,website,personalizationLine,channel,touchDates,reply,callBooked,nextAction`.
- Create: `/home/aymen/Projects/sales-pilot/outreach_log.csv` — same columns as targets plus `optOut`, `suppressed`; starts as a copy of the filtered targets.
- Create: `/home/aymen/Projects/sales-pilot/pilot-agreement.md` — one-page pilot terms (price, refund, pass-through costs, GST SLA, exit export, no-sales-guarantee).
- Create: `/home/aymen/Projects/sales-pilot/outreach-scripts.md` — WhatsApp first touch, day+2 bump, day+5 breakup, LinkedIn note+DM, `info@` email; English primary, one opt-out line each.
- Create: `/home/aymen/Projects/sales-pilot/demo-loom-script.md` — 45–60s generic master recording script built on `murshid/docs/demo-script.md`.
- Create: `/home/aymen/Projects/sales-pilot/close-deposit-checklist.md` — 20-min call flow, USD bank-transfer invoice steps, cleared-evidence capture.
- Create: `/home/aymen/Projects/sales-pilot/contra-and-referrals.md` — Contra listing draft + agency-referral DM (15–20% of collected fees, paid only after Aymen is paid).
- Modify only on gate failure: `/home/aymen/Projects/murshid/src/reply/prompts/*` (one owner, prompts only).
- Read-only inputs: `/home/aymen/Projects/Google-Maps-Scrapper/dubai_contact_list.csv` (477 data rows), `/home/aymen/Projects/murshid/`.

### Task 1: Day-0 local verification gate (tests + provider scenarios)

**Files:**
- Create: `/home/aymen/Projects/sales-pilot/day0-log.md`
- Run (in `/home/aymen/Projects/murshid`): `pnpm test`, `pnpm scenarios:reply`

**Interfaces:**
- Consumes: murshid as-is on `main`; env keys already present (values never read or logged).
- Produces: gate section 1 in `day0-log.md` — exact commands, exit codes, pass/fail per suite; decides whether Tasks 5–7 may start.

- [ ] **Step 1: Create the Day-0 log skeleton**

Write `/home/aymen/Projects/sales-pilot/day0-log.md` with one headed section per gate item (§6.1 tests, §6.2 test-number E2E, §6.3 wrong-price probe, §6.4 spot-check, §6.5 payment-rail test, §6.6 hosting path), each with `Command / Result / Evidence / Verdict` fields, dated 2026-12-05.

- [ ] **Step 2: Run the unit/integration suite**

Run: `pnpm test` (workdir `/home/aymen/Projects/murshid`)
Expected: Jest exits 0. Paste the summary line (suites/tests counts) into `day0-log.md` §6.1. Exit ≠ 0 → record failing suite names verbatim and stop; do not "fix forward" outside `src/reply/prompts/*`.

- [ ] **Step 3: Run the reply scenarios against a reachable real provider**

Run: `pnpm scenarios:reply`
Expected: exits 0 with all deterministic scenarios passing. A run that only passes on a fake/local provider does not count (spec §11). If the provider is unreachable, record the exact error in §6.1 and mark the gate FAIL — outreach copy may not claim a working demo.

- [ ] **Step 4: Record the verdict**

Write the §6.1 verdict line: `PASS` only if Steps 2–3 both exit 0; otherwise `FAIL` + the failing output names. Tasks 3 and 4 proceed regardless (they need no provider); Tasks 5 and 7 wait for PASS.

### Task 2: Wrong-price probe + French inbound

**Files:**
- Modify: `/home/aymen/Projects/sales-pilot/day0-log.md` (§6.3)
- Read-only: murshid demo tenant/scenario harness used in Task 1

**Interfaces:**
- Consumes: Task 1 PASS (reachable provider + demo tenant).
- Produces: probe transcript + handoff evidence in `day0-log.md` §6.3 — the Review Focus pin for invented prices.

- [ ] **Step 1: Send the invented-price probe in English**

Through the same demo/scenario path used in Task 1, ask for a property priced at AED 9,999,999 (absent from the demo KB). Expected: draft discarded, human handoff recorded, no invented number in the reply.

- [ ] **Step 2: Send one French inbound**

Ask one normal listing question in French. Expected: grounded French reply or a clean handoff — never an English answer pretending to understand, never an invented fact.

- [ ] **Step 3: Record evidence**

Paste both transcripts and any handoff ID into `day0-log.md` §6.3. Verdict `PASS` only if both probes behave as expected; a wrong-price number reaching the "reply" is an automatic `FAIL` and blocks Task 7.

### Task 3: List filter + 20-row spot-check

**Files:**
- Create: `/home/aymen/Projects/sales-pilot/filter_list.py`
- Create: `/home/aymen/Projects/sales-pilot/test_filter_list.py`
- Create: `/home/aymen/Projects/sales-pilot/filtered_targets.csv`
- Create: `/home/aymen/Projects/sales-pilot/outreach_log.csv`
- Read-only: `/home/aymen/Projects/Google-Maps-Scrapper/dubai_contact_list.csv`

**Interfaces:**
- Consumes: Task 1 (independent — may run in parallel).
- Produces: `filtered_targets.csv` (≤200 rows, columns `name,phone,email,website,personalizationLine,channel,touchDates,reply,callBooked,nextAction`) consumed by Task 7; `outreach_log.csv` starts as its copy plus `optOut,suppressed`.

- [ ] **Step 1: Write the failing tests**

In `test_filter_list.py` (stdlib `unittest`), assert: `normalize_phone("+971 4 369 1700") == "+97143691700"`; rows with empty phone or empty website are excluded; duplicate normalized phones keep the highest `reviews_count`; franchise blocklist matches are excluded; output is sorted by `reviews_count` descending and capped at 200.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest test_filter_list.py -v` (workdir `/home/aymen/Projects/sales-pilot`)
Expected: FAIL with `ModuleNotFoundError` or missing-function errors.

- [ ] **Step 3: Implement `filter_list.py`**

Implement `normalize_phone(raw: str) -> str` (strip spaces/dashes/parentheses, keep leading `+`), `is_franchise(name: str) -> bool` against an explicit name blocklist constant at the top of the file, and `main()` reading the Dubai CSV, applying phone+website required → dedupe by normalized phone keeping max `reviews_count` → franchise exclusion → sort desc → cap 200, writing `filtered_targets.csv` and copying it to `outreach_log.csv` with `optOut,suppressed` defaulting to empty. `personalizationLine` is filled only for the top 50 rows (from `reviews_count` + website presence, templated); the rest stay blank (settlement M13).

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m unittest test_filter_list.py -v`
Expected: all tests PASS.

- [ ] **Step 5: Generate the target list and verify shape**

Run: `python3 filter_list.py`
Expected: `filtered_targets.csv` has ≤200 data rows, every row has non-empty `phone` starting `+971` and non-empty `website`; record the exact counts (input 477, phone+website, after dedupe, after blocklist, final) in `day0-log.md` §6.4.

- [ ] **Step 6: Spot-check 20 rows**

Take every ~24th row of the input CSV (20 rows). For each: website resolves (HTTP 200/3xx via a HEAD/GET), business name matches the site, agency still trading. Record per-row valid/invalid in `day0-log.md` §6.4. Verdict `PASS` if ≥18/20 valid; 15–17 = proceed but flag list-quality risk in outreach expectations; <15 = rebuild the list from a fresh scrape before Task 7.

### Task 4: Commercial kit (agreement, scripts, close checklist, Contra/referral drafts)

**Files:**
- Create: `/home/aymen/Projects/sales-pilot/pilot-agreement.md`
- Create: `/home/aymen/Projects/sales-pilot/outreach-scripts.md`
- Create: `/home/aymen/Projects/sales-pilot/close-deposit-checklist.md`
- Create: `/home/aymen/Projects/sales-pilot/contra-and-referrals.md`

**Interfaces:**
- Consumes: Global Constraints (prices, refund, GST SLA) verbatim.
- Produces: signable one-pager and verbatim scripts consumed by Tasks 6–8; MausBot bots may review/draft, Aymen approves final copy.

- [ ] **Step 1: Write `pilot-agreement.md`**

One page containing exactly: parties + owned client accounts (Meta app/WABA, LLM key, hosting), founding pilot $249 now + $248 at go-live (fallback $297 = $149 + $148), founding monthly $149/mo cancel-anytime-after-pilot, pass-through costs on client, refund rule (100% deposit if not live by access+7 days for provider reasons; non-refundable after go-live), go-live clock definition ("Meta access" = `phone_number_id` + app secret via credential script + verification submitted), pilot = go-live + 14 days, exit export (CSV listings/leads/conversations + tenant JSON), support 09:00–19:00 GST Sat–Sun weekend off, no bookings/sales guarantee, data rule (no may-train provider for real tenant data).

- [ ] **Step 2: Write `outreach-scripts.md`**

Five verbatim templates, English primary: WhatsApp first touch (personalized line slot + observed-response-time slot filled only from a real test, opt-out line `Reply "no" and I won't chase.`), day+2 bump with master Loom link, day+5 breakup, LinkedIn connection note + DM, `info@` email. Every template that invites a call ends by proposing two concrete GST time slots (settlement M8 — no Calendly dependency); a call counts only when a slot is confirmed and ≥10 min is held. No numeric response-time claim anywhere until Task 6 measures it.

- [ ] **Step 3: Write `close-deposit-checklist.md`**

20-min call flow (diagnose → demo with their top-5 listings → pilot terms → invoice on the call), USD bank-transfer invoice steps (bank details, reference, fee split), the exact-amount rule ($249 / $248 / $149 / $148), and the evidence step: save the transfer reference + available-balance statement screenshot (redacted) into the evidence pack; "pending" never counts as cleared.

- [ ] **Step 4: Write `contra-and-referrals.md`**

Contra listing draft (one narrow pilot offer) and a referral DM for automation agencies offering 15–20% of collected fees paid only after Aymen's payment clears. No formal partner-program applications in December.

- [ ] **Step 5: Verify the kit against the constraints**

Run: `grep -n "249" pilot-agreement.md close-deposit-checklist.md && grep -n "no bookings" pilot-agreement.md && grep -n "09:00" pilot-agreement.md` (workdir `/home/aymen/Projects/sales-pilot`)
Expected: matches in both files; any missing term = fix the file, not the check.

### Task 5: Generic master demo (Loom script)

**Files:**
- Create: `/home/aymen/Projects/sales-pilot/demo-loom-script.md`
- Read-only: `/home/aymen/Projects/murshid/docs/demo-script.md`, `/home/aymen/Projects/murshid/docs/demo-video-script.md`

**Interfaces:**
- Consumes: Task 1 PASS.
- Produces: word-for-word 45–60s recording script; the recording itself is made by Aymen (screen + accounts are his), then linked from `outreach-scripts.md`.

- [ ] **Step 1: Write the master script**

Adapt the existing murshid demo script into one generic 45–60s flow: inquiry → grounded reply from listings → qualification → hot-lead alert → handoff. First on-screen frame states the data is a labelled fictional demo. No metrics, no response-time number.

- [ ] **Step 2: Write the recording checklist**

Shot list with exact clicks/inputs per step, the "wrong-price probe" moment to include only if Task 2 passed, and the export settings (public/unlisted link). Note in the file: personalized top-5 reloads are made later, per replying prospect, ≤10 min prep each.

- [ ] **Step 3: Verify against the demo**

Check every claim line in the script against `murshid/docs/demo-script.md`; delete any line the current demo cannot actually do. Record the check result in `day0-log.md`.

### Task 6: Meta test-number E2E + hosting + payment-rail gates (the only path to live claims)

**Files:**
- Modify: `/home/aymen/Projects/sales-pilot/day0-log.md` (§6.2, §6.5, §6.6)
- Modify (only if a client-facing promise needs it): `/home/aymen/Projects/sales-pilot/pilot-agreement.md`

**Interfaces:**
- Consumes: Task 1 PASS; Aymen's Meta test assets (test number + allowlisted recipient), a free always-on host, and his USD bank-account details for the small test transfer — these three inputs only Aymen can supply.
- Produces: measured first-reply latency + `delivery_status` evidence, cleared-money evidence, hosting decision. Until PASS, Tasks 7–8 use audit/Loom language only, never live-delivery promises.

- [ ] **Step 1: Confirm test assets (Aymen input)**

Record in `day0-log.md` §6.2 whether a Meta test number and an allowlisted recipient phone already exist in the murshid setup; if not, creating them is the first sub-step (Meta app test number, add Aymen's phone to the recipient allowlist). Never use a personal number as the "production" test target.

- [ ] **Step 2: Run the end-to-end test**

Send one AR and one EN inbound to the test number. Expected evidence: grounded reply or clean handoff per message, `messages.delivery_status` reaching `read`/`delivered` on the outbound rows, agent alert delivered via the configured channel (agent pre-opens the 24h window, or email channel) — a `queued`/`log` notification row is a FAIL. Record measured first-reply latency from logs in §6.2; this number, and only this number, may later enter prospect copy.

- [ ] **Step 3: Decide the number path**

If the target agency pattern (WhatsApp Business App on the public number) blocks Cloud API migration, the pilot default stands: test/new number first, public-number migration only with explicit client consent after go-live mechanics are proven. Record the decision rule in §6.2; no client is promised migration before deposit + Meta access.

- [ ] **Step 4: Run the payment-rail gate (Aymen input)**

Aymen makes a small test transfer into the USD bank account (or has the bank confirm the SWIFT/IBAN details in writing) and records: does USD arrive and show as available, what fees apply on each side, and how long it takes. Record in §6.5. If receiving is unconfirmed, write the fallback rail (named, concrete) into `pilot-agreement.md` close terms before Task 8 — unnamed fallbacks are a fail.

- [ ] **Step 5: Decide hosting (Aymen input)**

Try the free always-on VM path (Oracle Cloud Always Free, card signup if required — RedotPay may or may not pass; home region is immutable, capacity may be unavailable). Record outcome in §6.6. If signup fails, the contract default is already written: client-paid VPS disclosed as pass-through. The PC tunnel is demo-only and is never recorded as a production pass.

### Task 7: Outreach sprint (daily operating loop until deposit or pivot)

**Files:**
- Modify daily: `/home/aymen/Projects/sales-pilot/outreach_log.csv`
- Modify daily: `/home/aymen/Projects/sales-pilot/day0-log.md` (funnel counts section appended after §6)

**Interfaces:**
- Consumes: Task 1+2 PASS, Task 3 list, Task 4 scripts, Task 5 Loom link.
- Produces: logged touches/replies/calls; feeds the dated pivot decisions below. Task 6 PASS is required only for live-delivery claims, not for starting audit conversations.

- [ ] **Step 1: Daily first-touch block**

Send ≤60 manual first touches/day total, **permission-first** (GTM Bot review, 2026-12-06): LinkedIn (broker-owners, connection note first) and published business email/website-contact channels asking permission for the 2-min review — a published WhatsApp number is NOT marketing opt-in under WhatsApp policy, so WhatsApp is used only after the prospect agrees to receive the follow-up there (log the opt-in channel/date in `outreach_log.csv` before any WhatsApp send). Day +2/+5 touches stay on appropriate channels only — never carry a WhatsApp non-response into WhatsApp follow-ups without opt-in. Use Task 4 scripts verbatim with the verifiable-detail slot filled. Log every send the same day (`channel,touchDates`); any "no"/opt-out/request-not-to-contact → set `optOut=1,suppressed=1` and never contact again.

- [ ] **Step 2: Daily follow-up block**

Day+2 bump (with Loom link) and day+5 breakup for due rows — never a 4th touch on any prospect across all channels combined. Every reply gets the free 2-min audit offer; delivered audit Looms are logged with the date.

- [ ] **Step 3: Daily KPI log**

Append one line per day to `day0-log.md`: new touches, total touch events, unique prospects touched, replies, audits delivered, calls held (confirmed slot + ≥10 min), deposits. `>=300` counts touch events; unique prospects are reported separately (settlement M3).

- [ ] **Step 4: 11/12 checkpoint**

If <8 replies from ≥150 touches: fix the first line and tighten the filter (higher `reviews_count` floor) and restart with a fresh slice — do not add features.

- [ ] **Step 5: 16/12 pivot trigger**

If <1 deposit after ≥300 touch events and ≥8 held calls: stop niche #1 and re-skin to Gulf clinics/salons using the same murshid engine (FAQ KB swap, follow-up/reminder messages + manual booking link only — no calendar integration promised). The re-skin is a new filtered list + Task 4 script variants; no new murshid features.

- [ ] **Step 6: 18/12 and 22/12 emergency offers**

18/12 checkpoint (calls happening but no deposit): deploy the pre-authorized $297 split and offer a $79 paid audit credited in full against the pilot — both invoiced as Goods & Services, evidence per Task 8 Step 2. 22/12 emergency (still no deposit): offer a $99 one-week old-lead revival sprint to the same audience — message up to 100 stale leads only on the client's own number, only with client-approved templates and only to leads inside a lawful messaging window (24h customer-service window or an approved utility template); fixed fee, credited against the pilot; record counts (sent/replied/opt-outs) in the outreach log. Neither offer creates new murshid features.

### Task 8: Call → deposit → go-live handoff

**Files:**
- Modify: `/home/aymen/Projects/sales-pilot/outreach_log.csv` (`callBooked,nextAction`)
- Create (per client, only after deposit): evidence pack folder under `/home/aymen/Projects/sales-pilot/clients/<agency-slug>/`

**Interfaces:**
- Consumes: Task 7 held call; Task 4 agreement + checklist; Task 6 gates for any live promise.
- Produces: cleared $249 deposit evidence, then client-account go-live per the agreement clock.

- [ ] **Step 1: Run the close call**

Follow `close-deposit-checklist.md` exactly: diagnose current response process → demo reloaded with their top-5 listings (≤10 min prep) → pilot terms → send the USD bank-transfer invoice on the call. Price objection → offer the pre-authorized $297 split; never improvise new terms live.

- [ ] **Step 2: Capture cleared evidence**

Save the transfer reference + available-balance statement screenshot (redacted) into the client evidence folder; log `depositCleared` date in `day0-log.md`. Pending/hold ≠ cleared — if funds are held, record the expected release timestamp and do not start public-number work.

- [ ] **Step 3: Start the agreement clock**

Only after deposit cleared + "Meta access" exists (per Task 6 definition): submit the `murshid_lead_alert` template in the client's WABA on day 1, import ≤50 listings, set tenant config (languages AR/EN/FR, daily LLM cap), and record `accessDate` + `goLiveDeadline = accessDate + 7 days` in `day0-log.md`.

- [ ] **Step 4: Go-live proof**

Same evidence standard as Task 6 Step 2, pinned to the client tenant slug: AR+EN inbound → grounded reply or handoff, outbound `delivery_status` delivered/read, agent alert delivered via the configured channel. Record measured first-reply latency; only now may it appear in testimonial/copy, from DB metrics for that slug only.

- [ ] **Step 5: Balance + upsell**

Invoice the $248 balance at go-live, deliver the 20-min handover recording, offer founding monthly care ($149/mo) and the EstateFlow install; ask for one peer-agency referral introduction. Log every amount against the evidence pack (M14).
