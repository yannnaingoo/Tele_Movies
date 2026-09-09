#!/usr/bin/env bash
# Push required secrets/vars from .env.local onto Cloudflare Worker "tele-movies".
# Usage: cd nextjs-frontend && npm run cf:secrets
# Requires: wrangler login (once)

set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=".env.local"
WORKER="${CLOUDFLARE_WORKER_NAME:-tele-movies}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE"
  exit 1
fi

if ! npx wrangler whoami >/dev/null 2>&1; then
  echo "Not logged in to Cloudflare. Run: npx wrangler login"
  exit 1
fi

get_val() {
  local key="$1"
  # shellcheck disable=SC2002
  local line
  line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n1 || true)"
  if [[ -z "$line" ]]; then
    echo ""
    return
  fi
  local val="${line#*=}"
  # strip surrounding quotes
  val="${val%\"}"
  val="${val#\"}"
  val="${val%\'}"
  val="${val#\'}"
  printf '%s' "$val" | tr -d '\r'
}

require_put_secret() {
  local key="$1"
  local val
  val="$(get_val "$key")"
  if [[ -z "$val" || "$val" == your-* || "$val" == change-me* ]]; then
    echo "SKIP $key (missing or placeholder in $ENV_FILE)"
    return
  fi
  printf '%s' "$val" | npx wrangler secret put "$key" --name "$WORKER"
  echo "OK secret $key"
}

echo "Pushing secrets to Worker: $WORKER"
require_put_secret SUPABASE_SERVICE_ROLE_KEY
require_put_secret ADMIN_SESSION_SECRET
require_put_secret CRON_SECRET
require_put_secret TELEGRAM_BOT_TOKEN
require_put_secret SMTP_PASS

# Plain vars (NEXT_PUBLIC_*) — use wrangler versions secretly or dashboard.
# Prefer secret put for service role; for NEXT_PUBLIC use vars via deploy keep-vars + dashboard.
echo ""
echo "Also ensure these exist as Worker Runtime Variables (plain text) in the dashboard:"
echo "  NEXT_PUBLIC_SUPABASE_URL"
echo "  NEXT_PUBLIC_SUPABASE_ANON_KEY"
echo "  NEXT_PUBLIC_SITE_URL"
echo ""
echo "Done. Soft-redeploy is not required for secrets; reload https://natthamee.bar/admin/login"
