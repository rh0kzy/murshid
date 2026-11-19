# Murshid — recording checklist

Use this with [`docs/demo-script.md`](demo-script.md). Do a dry run before the prospect joins.

## 1. Phones

- **Customer phone** — a WhatsApp account that is a Meta **test recipient** (Meta App Dashboard → WhatsApp → Test Numbers). Send the script messages from here. Its real number will appear in the webhook logs/DB of the demo tenant — **blur it on screen** (the dashboard masks phones by default; never click *Reveal* while recording).
- **Agent phone** — a second WhatsApp account receiving hot-lead / handoff alerts. This is a real person's device/account: **hide its number and contact name** in any close-up, and mute unrelated notifications ( airplane mode + Wi-Fi is fine for WhatsApp).
- Put both phones on Do Not Disturb except WhatsApp; full battery; screen recording clean of personal wallpaper.
- The demo tenant's contact phones are the non-routable **`+000-DEMO-####`** range and the agent alias **`+000-DEMO-AGENT`** — these are fictional and must never be dialled.

## 2. Demo tenant & state

- Tenant: `demo-cedar-crest-realty` — "Cedar & Crest Realty". It is flagged `isDemo=true` and the dashboard shows a small **Demo data** badge on the client list and tenant header. Say out loud: *"This is fictional data for illustration."*
- Reset before every take so dates and counts are identical:

  ```bash
  pnpm demo:reset          # deterministic 40 conversations / 12 listings over 14 days
  ```

- `pnpm demo:load` is safe to re-run and adds nothing; `pnpm demo:remove` deletes the demo tenant and all its rows (never touches real tenants).
- If a live message pollutes a take, `pnpm demo:reset` again. Do **not** delete real tenants.

## 3. The 24-hour window

- Meta allows free-form outbound only within **24 h of the customer's last inbound**. Start every take with a fresh inbound message from the customer phone, then finish within the window.
- Outside the window, the app uses an **approved WhatsApp template configured by name** (`alertConfig.whatsappTemplate`); no template is hardcoded. If no template is configured, delivery is skipped and falls back to `log` — show the notification record, not a fake "sent" text.
- Demo activity is timestamped relative to load time; after `pnpm demo:reset` the latest conversations are "today".

## 4. Tunnel & webhook

- Start the backend with the app running, then expose it: `cloudflared tunnel --url http://localhost:3000` (or your usual tunnel).
- In Meta App Dashboard → Webhooks, point to `https://<tunnel>/webhooks/whatsapp` and subscribe to **messages**. Verify token = `WHATSAPP_VERIFY_TOKEN` from `.env`.
- Keep the tunnel URL off screen; it is an unauthenticated public ingress.
- `TRUST_PROXY=loopback` is correct locally; behind a tunnel set `TRUST_PROXY=1` so webhook rate limiting sees the real client IP.
- **Never** show `.env`, `ADMIN_API_KEY`, `WHATSAPP_APP_SECRET`, `MISTRAL_API_KEY`, `ENCRYPTION_KEY`, Meta dashboard tokens, or SMTP passwords. The backend key is server-side only — it must never appear in a browser tab.
- The admin API key and operator password are not the demo tenant credentials; if asked, the demo tenant is reachable in the dashboard at **Clients → Cedar & Crest Realty**. Operator login details are provisioned locally (`OPERATOR_USERNAME` / `OPERATOR_PASSWORD_HASH`) — rotate them before any external sharing.

## 5. On-screen hygiene

- Dashboard: keep **phone masking on** (do not press *Reveal*); collapse the URL bar so the tunnel/tenant ids are not shown.
- Blur: customer's real WhatsApp number/name, agent phone number/name, any personal messages, tokens/secrets, browser history, terminal scrollback.
- State clearly in the voice-over: **"Demo data — fictional agency, fictional customers, fictional numbers."**
- Avoid claiming live Mistral latency or Meta delivery unless both credentials were present during the take (`docs/demo-script.md` marks those steps).

## 6. Between takes

1. Stop the customer phone from sending further messages.
2. `pnpm demo:reset` (fresh 14-day window, no live-message pollution).
3. Re-check dashboard shows the **Demo data** badge and non-empty P0 pages: Overview, Leads, Handoffs, Conversations, Usage.
4. Re-arm the tunnel if it rotated its URL and update the Meta webhook callback.
5. Re-confirm the 24-hour window with one fresh inbound message.

## 7. Fast verification (no recording)

```bash
pnpm demo:load && pnpm demo:load      # idempotent: same row counts both times
pnpm test                              # includes demo isolation + idempotency tests
pnpm build && pnpm build:dashboard
```
