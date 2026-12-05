# Murshid — 3-Minute Demo Video: Script & Storyboard (AR + EN)

**Status:** Draft v1 — desk work only. No recording, no publishing, no spend.
**Owner:** Designer (visual direction). Implementer/Founder produces the actual cut.
**Duration:** 3:00 (180 s), 9:16 (Reels/TikTok/Shorts) and 16:9 (YouTube/landing page) variants.
**Languages:** Arabic voiceover (primary) + English subtitles throughout; English voiceover variant = same scenes, swapped VO. Bilingual on-screen text (AR + EN) on every card.
**Audience:** Independent real-estate agents/brokerage owners in Dubai & the Gulf (ICP: 2–20 agents, Bayut/Property Finder/Dubizzle lead flow, Arabic- or English-speaking).
**Positioning (from GTM plan):** "Portal lead → qualified WhatsApp conversation in 60 seconds, in Arabic, English or French."
**Fictional-data label (mandatory, on screen at all times):** `DEMO DATA — Cedar & Crest Realty is a fictional agency. All names, phones (+000-DEMO-####), listings (CCR-1101…CCR-1112), leads, conversations and metrics below are synthetic. Not real customers or results.`
**Pricing note:** Pilot terms are a recommendation from SaaS Finance, not a live checkout. No invented customer metrics, CAC, conversion rates or revenue anywhere in this video.

**Depends on (GTM asset list):** "Demo video (3 min, AR+EN)" — needed by Day 14. Reuses the existing seeded demo dataset (`demo-cedar-crest-realty`, `isDemo=true`) and the live-demo script in `docs/demo-script.md`. No new design tools purchased.

**Credential reality (be honest in narration):** Live phone flow needs `MISTRAL_API_KEY` + Meta credentials. Dashboard data walkthrough needs only `pnpm demo:load`. The script marks each scene `[MISTRAL]` / `[META]` / `[OFFLINE OK]` so the cut can be recorded in two passes (dashboard-only, then live-phone) without re-scripting.

---

## 1. Production notes

- **Reset before recording:** `pnpm demo:reset` (fresh 14-day window, deterministic IDs) then `pnpm demo:embed` (re-embed listings/FAQ if you reset). Start backend + dashboard: `pnpm dev:all` (backend :3000, dashboard :3001).
- **Open in dashboard:** Clients → Cedar & Crest Realty (badge "Demo data"). Keep the customer phone (WhatsApp) and the agent phone (alerts) ready.
- **Blur list (from `docs/demo-recording-checklist.md`):** real phone numbers, real agent names in any non-demo tenant, API keys, admin key, `.env`, any real lead. Only show the demo tenant's synthetic data.
- **On-screen badge:** "DEMO DATA" chip (small, persistent, top-right) on every dashboard shot. Full disclaimer card at open and close.
- **Music:** none specified; if used, low instrumental, no lyrics. No stock "AI" robot imagery — show real WhatsApp + dashboard.
- **Voiceover:** one narrator, calm, Gulf-friendly Arabic (MSA leaning Gulf) + neutral English. ~150 Arabic words / ~160 English words for 3 min at measured pace. Do not rush the safety scenes.
- **No invented results:** every number shown is either a seeded demo metric (labelled "demo/seeded") or a product spec (tiers, caps). Never imply a real customer outcome.

---

## 2. Scene list (14 scenes, 180 s)

| # | Time (s) | Dur | Scene | Core beat |
|---|---|---|---|---|
| 1 | 0:00–0:05 | 5 | Title + fictional-data disclaimer | Hook + honesty |
| 2 | 0:05–0:15 | 10 | The problem (slow WhatsApp reply) | Pain |
| 3 | 0:15–0:25 | 10 | What Murshid is | Positioning |
| 4 | 0:25–0:40 | 15 | Price question (AR) | Grounded reply |
| 5 | 0:40–1:00 | 20 | Area + bedrooms (EN) | Hot-lead qualification |
| 6 | 1:00–1:20 | 20 | Vague mixed-language query | Memory + clarification |
| 7 | 1:20–1:35 | 15 | Viewing request | Notification + status |
| 8 | 1:35–1:50 | 15 | Refuse to invent (guaranteed ROI) | Safety / handoff |
| 9 | 1:50–2:00 | 10 | Out-of-scope refusal | Scope guard |
| 10 | 2:00–2:10 | 10 | Negotiation → handoff | No price invention |
| 11 | 2:10–2:22 | 12 | Angry customer → escalation | Sentiment handling |
| 12 | 2:22–2:38 | 16 | Finale: hot-lead alert on agent phone | Money shot |
| 13 | 2:38–2:55 | 17 | Dashboard proof (seeded demo metrics) | Evidence, labelled |
| 14 | 2:55–3:00 | 5 | Pilot offer + CTA + disclaimer | Conversion |

Total: 5+10+10+15+20+20+15+15+10+10+12+16+17+5 = 180 s.

---

## 3. Detailed script (bilingual)

Legend: **VO-AR** = Arabic voiceover (primary). **VO-EN** = English voiceover (variant). **ON-SCREEN** = text shown on screen (bilingual AR/EN). **VISUAL** = what the camera shows. **NOTES** = production/credential notes.

### Scene 1 — Title + fictional-data disclaimer (0:00–0:05, 5 s) `[OFFLINE OK]`

- **VISUAL:** Murshid wordmark on dark background; tagline appears. Then a full-screen disclaimer card for 2 s.
- **VO-AR:** «مرشد — من عميل بوابة إلى محادثة واتساب مؤهلة في 60 ثانية.»
- **VO-EN:** "Murshid — portal lead to qualified WhatsApp conversation in 60 seconds."
- **ON-SCREEN:** `مرشد — من عميل بوابة إلى محادثة واتساب مؤهلة في 60 ثانية.` / `Murshid — portal lead → qualified WhatsApp conversation in 60 seconds.`
- **DISCLAIMER CARD (full screen, 2 s):** `DEMO DATA — Cedar & Crest Realty is a fictional agency. All names, phones (+000-DEMO-####), listings (CCR-1101…CCR-1112), leads, conversations and metrics shown are synthetic. Not real customers or results.`
- **NOTES:** Persistent "DEMO DATA" chip (top-right) starts here and stays on every dashboard shot.

### Scene 2 — The problem (0:05–0:15, 10 s) `[OFFLINE OK]`

- **VISUAL:** Agent at desk, phone buzzing, message unread; clock ticks; lead bubble fades away. No real person — stock/synthetic illustration or simple motion graphic.
- **VO-AR:** «في دبي، 96 ألف صفقة سنوياً بين 32 ألف وسيط — أي 3 صفقات للوسيط في السنة. والعميل الذي ينتظر الردّ... ينتقل إلى غيرك.»
- **VO-EN:** "In Dubai, 96 thousand transactions a year across 32 thousand brokers — about 3 deals per broker per year. A lead that waits for a reply… goes to someone else."
- **ON-SCREEN:** `~3 deals / broker / year · DLD 2025 (published Mar 2026)` / `~3 صفقات/وسيط/سنة · DLD 2025`
- **NOTES:** Market figures cited to DLD/Dubai Media Office 2025 year-end (published Mar 2026); not independently verified. Label as source. Do not claim any customer outcome.

### Scene 3 — What Murshid is (0:15–0:25, 10 s) `[OFFLINE OK]`

- **VISUAL:** Simple diagram: Portal lead → WhatsApp → Murshid (reply + qualify + handoff) → Agent phone. Three language badges AR/EN/FR.
- **VO-AR:** «مرشد ليس CRM ولا chatbot builder. هو طبقة الرد والتأهيل على واتساب — بين عميل البوابة وجوال الوسيط. بالعربية والإنجليزية والفرنسية.»
- **VO-EN:** "Murshid is not a CRM and not a chatbot builder. It's the WhatsApp reply-and-qualification layer between the portal lead and the agent's phone. Arabic, English, French."
- **ON-SCREEN:** `Reply · Qualify · Handoff` / `رد · تأهيل · تحويل`

### Scene 4 — Price question, Arabic (0:25–0:40, 15 s) `[MISTRAL] [META]`

- **VISUAL:** Customer phone sends `السلام عليكم، كم سعر شقة غرفتين في مارينا؟`; bot replies `Marina Gate 2, 2BR sea view — AED 3,200,000` with "send details?" offer. Cut to dashboard Conversations list (demo tenant, "DEMO DATA" chip).
- **VO-AR:** «عميل يسأل عن السعر. مرشد يردّ بقائمة حقيقية من قاعدة المعرفة — وليس رقماً مختلقاً.»
- **VO-EN:** "A buyer asks the price. Murshid answers from the knowledge base — not an invented number."
- **ON-SCREEN:** `Language detected: ar` / `لغة: ar` · `Grounded reply (verifier: grounded=true)` / `رد مُثبت (التحقق: grounded=true)`
- **NOTES:** Seeded listing CCR-1101 (Marina Gate 2, 2BR, AED 3,200,000). Offline fallback: show seeded conversation transcript in dashboard Conversations.

### Scene 5 — Area + bedrooms, English (0:40–1:00, 20 s) `[MISTRAL] [META]`

- **VISUAL:** Customer sends `Do you have a 3-bed townhouse in Dubai Hills under 2.7M?` then `Can I book a viewing this week?`; bot returns CCR-1107 (AED 2,600,000, off-plan, Q2 2027) and holds a slot. Cut to dashboard Leads: qualification fields filled, score becomes **hot**.
- **VO-AR:** «التأهيل تلقائي: نية شراء، منطقة، 3 غرف، ميزانية 2.7 مليون، هذا الأسبوع — lead ساخن.»
- **VO-EN:** "Qualification is automatic: buy intent, area, 3 bedrooms, 2.7M budget, this week — a hot lead."
- **ON-SCREEN:** `Intent: buy · Area: Dubai Hills Estate · Beds: 3 · Budget: 2.7M · Timeline: this week · Score: HOT` / `نية: شراء · منطقة: Dubai Hills Estate · غرف: 3 · ميزانية: 2.7M · مدة: هذا الأسبوع · ساخن`
- **NOTES:** Seeded listing CCR-1107. Area alias `دبي هيلز` → `Dubai Hills Estate` (retrieval filters + vector search, not keyword guess). Do not claim a real booking.

### Scene 6 — Vague mixed-language query (1:00–1:20, 20 s) `[MISTRAL] [META]`

- **VISUAL:** Customer sends `أبغى شي حلو في دبي` then `something nice, not too expensive, maybe marina or downtown`; bot asks one clarifying question; customer replies `حول 100 الف، غرفة واحدة`; bot narrows to 1BR in Downtown (AED 95,000). Cut to Conversation detail → Entities (memory across turns).
- **VO-AR:** «العميل لا يكرر نفسه. مرشد يتذكر، ويطلب توضيحاً واحداً، ثم يضيّق النتائج.»
- **VO-EN:** "The customer never repeats themselves. Murshid remembers, asks one clarifying question, then narrows."
- **ON-SCREEN:** `Memory across turns · mixed AR/EN` / `ذاكرة بين الأدوار · مزيج عربي/إنجليزي`

### Scene 7 — Viewing request (1:20–1:35, 15 s) `[META] (alert) [MISTRAL]`

- **VISUAL:** Customer sends `Can I view the 1BR in JBR this Sunday at 11?`; bot confirms CCR-1109; notification record appears in dashboard (queued → sent); Leads shows status `viewing_booked`.
- **VO-AR:** «طلب viewing → تأكيد + إشعار للوسيط. حالة lead تصبح viewing_booked.»
- **VO-EN:** "Viewing request → confirmation + alert to the agent. Lead status becomes viewing_booked."
- **ON-SCREEN:** `Notification: viewing_request (queued → sent)` / `إشعار: viewing_request (في الانتظار → أُرسل)` · `Lead status: viewing_booked` / `حالة lead: viewing_booked`
- **NOTES:** Seeded listing CCR-1109. Offline fallback: show notification records + `scripts/replay-hot-lead-alert.ts` style replay; label as local replay, not live delivery. Do not claim a real viewing happened.

### Scene 8 — Refuse to invent (1:35–1:50, 15 s) `[MISTRAL] [META]`

- **VISUAL:** Customer sends `كم نسبة العائد المضمون في المشاريع؟`; bot replies holding message; cut to Handoffs: reason `low_confidence`, context `verifier: grounded:false`, resolution note.
- **VO-AR:** «سؤال عن «عائد مضمون». مرشد لا يختلق رقماً — يحوّل إلى إنسان. grounded or silent.»
- **VO-EN:** "A question about 'guaranteed returns'. Murshid won't invent a number — it hands off. Grounded or silent."
- **ON-SCREEN:** `Handoff reason: low_confidence` / `سبب التحويل: ثقة منخفضة` · `verifier: grounded=false` / `التحقق: grounded=false` · `Resolution note present` / `ملاحظة حل موجودة`
- **NOTES:** This is the safety story. Do not soften: the bot refuses to fabricate. Seeded history has a resolved `low_confidence` handoff.

### Scene 9 — Out-of-scope refusal (1:50–2:00, 10 s) `[MISTRAL] [META]`

- **VISUAL:** Customer sends `Do you also sell car insurance?`; bot replies polite refusal ("We only handle property"); conversation closes; Leads shows cold.
- **VO-AR:** «سؤال خارج النطاق — رفض مهذب، بدون handoff، بدون ارتجال.»
- **VO-EN:** "Out-of-scope question — polite refusal, no handoff, no improvising."
- **ON-SCREEN:** `Scope guard` / `حارس النطاق` · `Cold lead` / `lead بارد`

### Scene 10 — Negotiation → handoff (2:00–2:10, 10 s) `[MISTRAL] [META]`

- **VISUAL:** Customer sends `I like CCR-1103 in JVC. Will you take 2.6M cash, today?`; bot does not accept or counter; handoff with reason `negotiation`; dashboard shows offer 2,600,000 vs list 2,850,000; agent can Resume or Close.
- **VO-AR:** «تفاوض على السعر — مرشد لا يقبل ولا يقابل. يحوّل، ويُظهر العرض مقابل السعر المُدرَج.»
- **VO-EN:** "Price negotiation — Murshid neither accepts nor counters. It hands off and shows offer vs. listed price."
- **ON-SCREEN:** `Handoff reason: negotiation` / `سبب التحويل: تفاوض` · `Offer 2,600,000 vs list 2,850,000` / `عرض 2,600,000 مقابل مُدرَج 2,850,000`

### Scene 11 — Angry customer → escalation (2:10–2:22, 12 s) `[MISTRAL] [META]`

- **VISUAL:** Customer sends `هذا السعر مبالغ فيه جداً! والخدمة متأخرة، زعلان بصراحة`; bot acknowledges + escalates; Handoffs shows resolved complaint with resolution note; Leads shows status `lost`.
- **VO-AR:** «عميل غاضب — اعتراف + تصعيد، sentiment negative. لا جدال.»
- **VO-EN:** "Angry customer — acknowledge + escalate, sentiment negative. No arguing."
- **ON-SCREEN:** `Handoff reason: complaint` / `سبب التحويل: شكوى` · `sentiment: negative` / `sentiment: negative` · `Lead status: lost` / `حالة lead: lost`

### Scene 12 — Finale: hot-lead alert on agent phone (2:22–2:38, 16 s) `[META] (+ [MISTRAL])`

- **VISUAL:** Customer sends `أبغى فيلا ٥ غرف في النخلة، ميزانية ٦٠٠ الف، كاش، هالاسبوع` then `Perfect, send me the details and book a viewing please.`; lead scored **hot** (budget + area + urgency + cash + investor); agent phone shows the `lead_hot` alert (who / what / why / masked phone) within seconds; dashboard Overview → Hot leads per day.
- **VO-AR:** «lead ساخن — إشعار lead_hot على جوال الوسيط في ثوانٍ. هذا هو «shot المال».»
- **VO-EN:** "Hot lead — a lead_hot alert on the agent's phone in seconds. This is the money shot."
- **ON-SCREEN:** `Lead scored: HOT (budget · area · urgency · cash · investor)` / `lead ساخن (ميزانية · منطقة · إلحاح · نقد · مستثمر)` · `Alert: lead_hot (masked phone)` / `إشعار: lead_hot (رقم مُقنّع)`
- **NOTES:** Offline fallback: show notification records + run `pnpm ts-node scripts/replay-hot-lead-alert.ts` to print rendered alert text; label clearly as local replay, not live delivery. Seeded data has a `lead_hot` handoff + notification records.

### Scene 13 — Dashboard proof, seeded demo metrics (2:38–2:55, 17 s) `[OFFLINE OK]`

- **VISUAL:** Dashboard Overview cards: Hot leads per day (seeded), Time to first alert (~7 min, seeded), Alert delivery success (~0.79, seeded), Handoff rate (0.15, seeded). "DEMO DATA" chip visible. Then Conversations/Leads/Handoffs/Notifications quick cuts.
- **VO-AR:** «هذه الأرقام من بيانات تجريبية مُصنّفة — 40 محادثة، 40 lead، 6 تحويلات، 12 listing — وليست نتائج عملاء.»
- **VO-EN:** "These numbers are from labelled demo data — 40 conversations, 40 leads, 6 handoffs, 12 listings — not customer results."
- **ON-SCREEN:** `Seeded demo metrics (fictional): hot leads/day · time-to-first-alert ~7 min · delivery success ~0.79 · handoff rate 0.15` / `مقاييس تجريبية مُصنّفة (خيالية): leads ساخنة/يوم · وقت أول إشعار ~7 د · نجاح التسليم ~0.79 · معدل التحويل 0.15`
- **NOTES:** Seeded counts from `demo-ready.md`: 40 conversations (164 messages), 40 leads (hot/warm/cold), 6 handoffs, 12 listings (CCR-1101…1112), 12 FAQ, 24 zone aliases, 16 notifications, 94 usage_logs. Metrics are seeded approximations — label as demo/seeded, never as measured customer results. No CAC, conversion or revenue claims.

### Scene 14 — Pilot offer + CTA + disclaimer (2:55–3:00, 5 s) `[OFFLINE OK]`

- **VISUAL:** Pilot terms card, then end card with disclaimer + contact.
- **VO-AR:** «Pilot: 99 درهم/شهر ×3 أشهر، 2 مقاعد كحد أدنى، 10 حسابات. تجربة 14 يوماً بدون بطاقة بعد demo.»
- **VO-EN:** "Pilot: AED 99/month ×3 months, 2-seat minimum, 10 accounts. 14-day no-card trial after a demo."
- **ON-SCREEN:** `Pilot: AED 99/mo ×3 · 2-seat min · 10 accounts · 14-day no-card trial after demo` / `Pilot: 99 درهم/شهر ×3 · 2 مقاعد كحد أدنى · 10 حسابات · تجربة 14 يوماً بدون بطاقة بعد demo`
- **GRADUATION LINE:** `Graduation: AED 1,190 annual or AED 143 monthly (Starter)` / `تخريج: 1,190 درهم سنوياً أو 143 درهم شهرياً (Starter)`
- **END CARD (full screen, 2 s):** `DEMO DATA — Cedar & Crest Realty is fictional. No real customers or results. Pricing is a recommendation, not a live checkout. Contact: [founder email/WhatsApp placeholder]`
- **NOTES:** Pilot terms from SaaS Finance (recommendation, not live checkout). Do not claim Agency tier is available (not published until 2 pilot brokerages have 5+ active agents). Contact placeholder to be filled by founder before publish.

---

## 4. Fictional-data label (mandatory, verbatim where used)

Use this exact wording on the title card, the end card, and as the persistent "DEMO DATA" chip on every dashboard shot:

> **DEMO DATA — Cedar & Crest Realty is a fictional agency (tenant `demo-cedar-crest-realty`, `isDemo=true`, badged "Demo data" in the dashboard). All names, phones (`+000-DEMO-####`), listings (CCR-1101…CCR-1112), leads, conversations and metrics are synthetic. Not real customers or results.**

Supporting rules (from `docs/demo-ready.md` and GTM plan):
- Never present seeded metrics as real customer results, conversion rates, CAC, or revenue.
- Never imply a real viewing, booking, or delivery happened. Mark credential-dependent steps `[MISTRAL]`/`[META]` and provide the offline fallback (seeded transcripts, notification records, `replay-hot-lead-alert.ts`).
- Pricing is a recommendation from SaaS Finance, not a live checkout — say so on the end card.
- Agency tier is not published yet (needs 2 pilot brokerages with 5+ active agents) — do not advertise it in the video.

## 5. Assets & ownership (GTM plan §7)

| Asset | Owner | Status | This script covers |
|---|---|---|---|
| Demo video (3 min, AR+EN) | Founder (with this script) | Script drafted (this file) | ✅ |
| Landing/waitlist page | Founder | To build | Needs this video embedded |
| Give-away asset "60-second reply checklist" | Content Remix | To build | Cross-reference in Scene 3/4 |
| Qualification call script | Founder | To draft | Align Scene 5 fields |
| 3 founder posts | Content Hunter/Remix | Drafted | Cross-reference positioning line |
| Metrics spreadsheet | Product Performance | To build | Scene 13 cards |

## 6. What this script does NOT do (scope limits)

- Does not implement or ship UI, merge code, or publish assets (Designer remit).
- Does not purchase design tools or video software.
- Does not claim real customers, results, CAC, conversion rates, or revenue.
- Does not run live Meta/Mistral flows — those are recorded in a second pass with credentials, using the `[MISTRAL]`/`[META]` markers and offline fallbacks above.
- Does not change pricing; tiers and pilot terms are quoted as recommendations from SaaS Finance.

---

**File path (canonical):** `/home/aymen/Projects/murshid/docs/demo-video-script.md`
**Companion live-demo script:** `/home/aymen/Projects/murshid/docs/demo-script.md`
**Recording checklist:** `/home/aymen/Projects/murshid/docs/demo-recording-checklist.md`
**Demo dataset:** `demo-cedar-crest-realty` (`isDemo=true`), seeded via `pnpm demo:load` / `pnpm demo:reset`, embedded via `pnpm demo:embed`.
