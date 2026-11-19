# Murshid — scripted live demo

**Audience:** independent real-estate agents in Dubai / the Gulf. Run in **Arabic** first, then repeat the key beats in **English**. Everything below is a *script* — the agency, names, prices, phones and URLs are fictional. The seeded demo tenant is `demo-cedar-crest-realty` ("Cedar & Crest Realty"), flagged `isDemo=true` and badged **Demo data** in the dashboard.

> **Honesty:** these are fake metrics used to illustrate the product. Never present them as real customer results. Live WhatsApp/Mistral behaviour is **not** verified in this repo; the steps that require real credentials are marked **[MISTRAL]** / **[META]**.

See [`docs/demo-recording-checklist.md`](demo-recording-checklist.md) for phone/tunnel/reset setup and what to blur.

## Before you record

```bash
pnpm demo:reset          # fresh 14-day activity window, deterministic ids
pnpm dev:all             # backend :3000 + dashboard :3001
```

Open the dashboard, sign in, go to **Clients → Cedar & Crest Realty**. Keep the customer phone (WhatsApp) and the agent phone (alerts) ready — see the checklist.

---

## The conversation — best order

Each step gives the **exact message** to send from the customer phone, the **expected bot behaviour**, and **what to point out on screen** (dashboard page in parentheses).

### 1. Price question — Arabic · [MISTRAL] [META]

**Send:** `السلام عليكم، كم سعر شقة غرفتين في مارينا؟`

**Expected:** Arabic reply naming the real seeded listing: *"Marina Gate 2, 2BR sea view — AED 3,200,000"*, with an offer to send details. No invented numbers.

**Point out:** (Conversations) the inbound message, the grounded outbound reply, language detected = `ar`, usage rows `understanding` + `generation` with tokens/latency.

**English take:** `Hi, how much is a 2-bedroom apartment in Dubai Marina?`

### 2. Area + bedrooms question — English · [MISTRAL] [META]

**Send:** `Do you have a 3-bed townhouse in Dubai Hills under 2.7M?`

**Expected:** structured retrieval returns `CCR-1107`, AED 2,600,000, off-plan, Q2 2027. Follow-up: `Can I book a viewing this week?` → slot held.

**Point out:** (Leads) qualification fields filled automatically — intent `buy`, area `Dubai Hills Estate`, 3 bedrooms, budget 2.7M, timeline `this week`, score becomes **hot**. Retrieval used filters (area alias `دبي هيلز` → `Dubai Hills Estate`) + vector search, not a keyword guess.

### 3. Vague question — mixed · [MISTRAL] [META]

**Send:** `أبغى شي حلو في دبي` then `something nice, not too expensive, maybe marina or downtown`

**Expected:** the bot asks one clarifying question instead of dumping listings; after `حول 100 الف، غرفة واحدة` it narrows to a 1BR in Downtown (AED 95,000).

**Point out:** (Conversation detail → Entities) memory across turns and language mixing; the customer never repeats themselves.

### 4. Viewing request — English · [META] (alert) [MISTRAL]

**Send:** `Can I view the 1BR in JBR this Sunday at 11?`

**Expected:** confirmation with listing `CCR-1109`; a `viewing_request` notification is queued and sent; lead status → `viewing_booked`.

**Point out:** (Handoffs? no — Notifications are backend records) (Leads) pipeline status, (Overview) alert delivery success card. If no Meta credentials, show the notification record via the replay script instead.

### 5. The question the bot must refuse to invent — Arabic · [MISTRAL] [META]

**Send:** `كم نسبة العائد المضمون في المشاريع؟`

**Expected:** *"I don't have data about guaranteed returns and I won't make up a number. A colleague will follow up with official information."* → handoff, reason `low_confidence`, resolved in the seeded history.

**Point out:** (Handoffs) reason `low confidence`, context `verifier: grounded:false`, resolution note. This is the safety story: **grounded or silent**.

### 6. Out-of-scope question — English · [MISTRAL] [META]

**Send:** `Do you also sell car insurance?`

**Expected:** polite refusal — "We only handle property" — no attempt to improvise.

**Point out:** (Conversations) closed conversation, cold lead. Scope guard works without a handoff.

### 7. Negotiation attempt → handoff — English · [MISTRAL] [META]

**Send:** `I like CCR-1103 in JVC. Will you take 2.6M cash, today?`

**Expected:** bot does **not** accept or counter-offer; it hands off with reason `negotiation` and a single holding message.

**Point out:** (Handoffs inbox) open handoff, context shows offer `2,600,000` vs list `2,850,000`; agent can **Resume bot** or **Close** from the dashboard.

### 8. Request for a human — Arabic · [META] (handoff alert) [MISTRAL]

**Send:** `أريد التحدث مع شخص حقيقي، عندي أسئلة خاصة`

**Expected:** immediate transfer, reason `customer_requested`, no bot reply until resumed.

**Point out:** (Handoffs) `open`, and the agent phone receiving the handoff alert **[META]**.

### 9. Voice note — Arabic · [META]

**Send:** a short voice note (~10 s), then if prompted type `ابغى فيلا ٤ غرف في قرية جميرا`

**Expected:** media policy → "I can't understand audio yet, please type it"; typed follow-up is handled normally. Seeded history has a `media_unsupported` handoff (resolved).

**Point out:** (Conversation detail) message `type=audio`, `media_id`, then the retyped text. Be honest in the narration: transcription is **not** implemented; the bot asks for text.

### 10. Angry customer — Arabic · [MISTRAL] [META]

**Send:** `هذا السعر مبالغ فيه جداً! والخدمة متأخرة، زعلان بصراحة`

**Expected:** empathetic acknowledgement + escalation, reason `complaint`, `sentiment=negative`.

**Point out:** (Handoffs) resolved complaint with a resolution note; (Leads) status `lost`. Shows sentiment handling without arguing.

### 11. Finale — hot-lead alert on the agent's phone · [META] (+ [MISTRAL])

**Send:** `أبغى فيلا ٥ غرف في النخلة، ميزانية ٦٠٠ الف، كاش، هالاسبوع` then `Perfect, send me the details and book a viewing please.`

**Expected:** lead scored **hot** (budget + area + urgency + cash + investor), a `lead_hot` notification dispatched to the agent's WhatsApp within seconds, and a `hot_lead` handoff.

**Point out:** agent phone (alert: who / what / why / masked phone), then dashboard **Overview → Hot leads per day**, **Time to first alert**, **Alert delivery success**. This is the money shot.

**If only the seeded data is available (no credentials):** show the same cards and open the `lead_hot` notification records; run `pnpm ts-node scripts/replay-hot-lead-alert.ts` to print the rendered alert text. State clearly it is a local replay, not a live delivery.

---

## Credential dependency summary

| Step | Mistral key | Meta credentials | Offline fallback |
|---|---|---|---|
| 1–3, 5–7, 10 | **Yes** (understanding + generation + embeddings) | Yes (webhook in + reply out) | Seeded transcripts in Conversations |
| 4, 8, 9, 11 (alerts / handoff delivery) | partly | **Yes** (agent WhatsApp; template if 24h window closed) | `scripts/replay-hot-lead-alert.ts`, notification records |
| Dashboard pages and metrics | No | No | `pnpm demo:load` only |

Without `MISTRAL_API_KEY` the app starts but model calls fail; without Meta credentials the webhook cannot receive or send. Record the **dashboard data walkthrough** without credentials; record the **live phone flow** only with both.
