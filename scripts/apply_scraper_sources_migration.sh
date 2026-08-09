#!/usr/bin/env bash
# Apply 004_scraper_sources.sql when DATABASE_URL is set, e.g.:
#   export DATABASE_URL='postgresql://postgres:YOUR_PASSWORD@db.PROJECT.supabase.co:5432/postgres'
#   ./scripts/apply_scraper_sources_migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SQL="$ROOT/supabase/migrations/004_scraper_sources.sql"
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Set DATABASE_URL to your Supabase Postgres connection string, then re-run."
  echo "Or paste $SQL into the Supabase SQL Editor."
  exit 1
fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$SQL"
echo "Applied $SQL"
