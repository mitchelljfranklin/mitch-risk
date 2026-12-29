#!/usr/bin/env bash
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not set."
  echo "Usage: DATABASE_URL=\"postgresql://...\" bash scripts/setup-db.sh"
  exit 1
fi

echo "=== Mitch-Risk database setup ==="
echo ""

echo "Applying migrations..."
npx prisma migrate deploy
echo ""

if [ -n "${SEED_MARKER:-}" ]; then
  SEED_MARKER="$SEED_MARKER"
else
  seed_key="$(node -e "const crypto = require('node:crypto'); process.stdout.write(crypto.createHash('sha256').update(process.env.DATABASE_URL || '').digest('hex').slice(0, 16));")"
  if [ -z "$seed_key" ]; then
    echo "ERROR: failed to derive a seed marker key from DATABASE_URL." >&2
    exit 1
  fi
  SEED_MARKER="${TMPDIR:-/tmp}/mitch-risk-seeded-${seed_key}"
fi
SKIP_SEED="${SKIP_SEED:-false}"

if [ "$SKIP_SEED" = "true" ]; then
  echo "Seed skipped (SKIP_SEED=true)."
elif [ -f "$SEED_MARKER" ]; then
  echo "Seed already applied for this database (marker file exists at $SEED_MARKER)."
else
  echo "Seeding database..."
  npx prisma db seed
  mkdir -p "$(dirname "$SEED_MARKER")"
  touch "$SEED_MARKER"
  echo "Seed complete."
fi

echo ""
echo "Database is ready. Start the app container with the same DATABASE_URL."
