#!/usr/bin/env bash
set -euo pipefail
umask 077

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_USER="${DB_USER:-mitch}"
DB_NAME="${DB_NAME:-mitch_risk}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"

if [ -z "${PGPASSWORD:-}" ] && [ -z "${PGPASSFILE:-}" ]; then
  echo "ERROR: No database password configured." >&2
  echo "Set PGPASSWORD (or PGPASSFILE) for the database user, for example:" >&2
  echo "  PGPASSWORD='<db-password>' ./scripts/backup.sh" >&2
  echo "Optional overrides: DB_USER, DB_NAME, DB_HOST, DB_PORT, BACKUP_DIR." >&2
  exit 1
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "ERROR: pg_dump was not found on PATH." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

FILENAME="${BACKUP_DIR}/mitch_risk_${TIMESTAMP}.sql.gz"
PARTIAL_FILENAME="${FILENAME}.partial.$$"
cleanup() {
  rm -f -- "$PARTIAL_FILENAME"
}
trap cleanup EXIT

echo "Backing up $DB_NAME to $FILENAME ..."
pg_dump \
  -h "$DB_HOST" \
  -p "$DB_PORT" \
  -U "$DB_USER" \
  -d "$DB_NAME" \
  --no-owner \
  --no-acl \
  | gzip > "$PARTIAL_FILENAME"

if [ ! -s "$PARTIAL_FILENAME" ]; then
  echo "ERROR: Backup file is empty; backup failed." >&2
  exit 1
fi

mv -f -- "$PARTIAL_FILENAME" "$FILENAME"
trap - EXIT

echo "Done: $FILENAME ($(du -h "$FILENAME" | cut -f1))"

# Keep last 7 daily backups
backup_index=0
while IFS= read -r old_backup; do
  backup_index=$((backup_index + 1))
  if [ "$backup_index" -gt 7 ]; then
    rm -f -- "$old_backup"
  fi
done < <(
  find "$BACKUP_DIR" -maxdepth 1 -name "mitch_risk_*.sql.gz" -type f | sort -r
)
