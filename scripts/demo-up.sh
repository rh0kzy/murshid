#!/usr/bin/env bash
# Murshid demo stack bring-up / teardown.
#
#   bash scripts/demo-up.sh        # postgres+redis, app, tunnel; prints webhook URL
#   bash scripts/demo-up.sh status # health + current tunnel URL
#   bash scripts/demo-up.sh down   # stop app + tunnel (containers/data kept)
#
# The tunnel is a Cloudflare quick tunnel: its URL changes on every restart.
# After `up`, paste the printed Callback URL into Meta (WhatsApp -> Configuration
# -> Webhook) if it differs from what is currently configured there.
set -u
cd "$(dirname "$0")/.." || exit 1
mkdir -p tmp
APP_LOG=tmp/demo-app.log
TUNNEL_LOG=tmp/demo-tunnel.log
APP_URL=http://localhost:3000

fmt() { printf '%s\n' "$*"; }

app_running() { curl -s -m 2 -o /dev/null "$APP_URL/healthz/ready"; }
tunnel_pid() { pgrep -f 'cloudflared tunnel --url http://localhost:3000' | head -1; }
tunnel_url() {
  # Current log first, then the previous session's log location.
  { grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" 2>/dev/null;
    grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /tmp/opencode/murshid-tunnel.log 2>/dev/null; } | head -1
}

cmd="${1:-up}"

case "$cmd" in
status)
  fmt "app:    $(curl -s -m 2 $APP_URL/healthz/ready || echo DOWN)"
  fmt "tunnel: $(tunnel_pid >/dev/null && echo "pid $(tunnel_pid) $(tunnel_url)" || echo DOWN)"
  docker compose ps --format '{{.Service}} {{.Status}}' 2>/dev/null | sed 's/^/db\/redis: /'
  exit 0
  ;;
down)
  for p in $(pgrep -f 'dist/mai[n].js'); do kill "$p" 2>/dev/null; done
  for p in $(pgrep -f 'tsc-watc[h] --onSuccess'); do kill "$p" 2>/dev/null; done
  tp=$(tunnel_pid); [ -n "$tp" ] && kill "$tp" 2>/dev/null
  fmt "app + tunnel stopped (postgres/redis left running; data untouched)"
  exit 0
  ;;
up) ;;
*)
  fmt "usage: bash scripts/demo-up.sh [up|status|down]"
  exit 2
  ;;
esac

fmt "==> postgres + redis"
docker compose up -d postgres redis >/dev/null 2>&1 || { fmt "ERROR: docker compose failed"; exit 1; }

fmt "==> app on :3000"
if app_running; then
  fmt "app already healthy"
else
  setsid nohup pnpm start:dev >"$APP_LOG" 2>&1 </dev/null &
  for _ in $(seq 1 30); do
    app_running && break
    sleep 2
  done
  if app_running; then
    fmt "app healthy (log: $APP_LOG)"
  else
    fmt "ERROR: app did not come up; see $APP_LOG"
    exit 1
  fi
fi

fmt "==> cloudflare quick tunnel"
if [ -z "$(tunnel_pid)" ]; then
  setsid nohup cloudflared tunnel --url "$APP_URL" --no-autoupdate >"$TUNNEL_LOG" 2>&1 </dev/null &
  for _ in $(seq 1 15); do
    [ -n "$(tunnel_url)" ] && break
    sleep 2
  done
fi
URL=$(tunnel_url)
if [ -z "$URL" ]; then
  fmt "ERROR: tunnel URL not found; see $TUNNEL_LOG"
  exit 1
fi

VERIFY_TOKEN=$(grep -E '^WHATSAPP_VERIFY_TOKEN=' .env | cut -d= -f2-)
fmt ""
fmt "============================================================"
fmt "DEMO STACK UP"
fmt "  Tunnel URL:   $URL"
fmt "  Callback URL: $URL/webhooks/whatsapp"
fmt "  Verify token: $VERIFY_TOKEN"
fmt "  Test number:  +1 (555) 138-7003  (phone_number_id in tenant_channels)"
fmt ""
fmt "Paste Callback URL + Verify token in Meta:"
fmt "  WhatsApp -> Configuration -> Webhook -> Edit -> Verify and save"
fmt "Then subscribe the 'messages' field and test from the allowlisted phone."
fmt "============================================================"
