#!/usr/bin/env bash
# Apply a Supabase migration when DATABASE_URL is set, e.g.:
#   export DATABASE_URL='postgresql://postgres:YOUR_PASSWORD@db.PROJECT.supabase.co:5432/postgres'
#   ./scripts/apply_migration.sh 005_scrape_queue.sql
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:-005_scrape_queue.sql}"
SQL="$ROOT/supabase/migrations/$NAME"
if [[ ! -f "$SQL" ]]; then
  echo "Missing migration file: $SQL"
  exit 1
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Set DATABASE_URL to your Supabase Postgres connection string, then re-run."
  echo "Or paste $SQL into the Supabase SQL Editor."
  exit 1
fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$SQL"
echo "Applied $SQL"
