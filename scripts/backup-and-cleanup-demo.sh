#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# eClinic ERP — Backup & Safe Demo Cleanup Script
# =============================================================================
# Creates a compressed PostgreSQL pg_dump backup, verifies archive integrity
# with pg_restore --list, and then executes database/cleanup/01-cleanup-demo-data.sql.
#
# Required env (either DATABASE_URL or standard PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD):
#   export DATABASE_URL="postgres://postgres:<password>@localhost:5432/eclinic_erp"
#
# Usage:
#   ./scripts/backup-and-cleanup-demo.sh          # interactive confirmation
#   ./scripts/backup-and-cleanup-demo.sh --yes    # non-interactive confirmation
# =============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLEANUP_SQL="$ROOT_DIR/database/cleanup/01-cleanup-demo-data.sql"
BACKUP_DIR="$ROOT_DIR/backups"
AUTO_CONFIRM="${1:-}"

for tool in pg_dump pg_restore psql; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "ERROR: Required PostgreSQL client tool '$tool' was not found in PATH." >&2
    exit 1
  fi
done

if [ ! -f "$CLEANUP_SQL" ]; then
  echo "ERROR: Cleanup SQL file not found at $CLEANUP_SQL" >&2
  exit 1
fi

if [ -z "${DATABASE_URL:-}" ] && [ -z "${PGDATABASE:-}" ]; then
  echo "ERROR: Set DATABASE_URL (or PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD) before running." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="$BACKUP_DIR/eclinic_pre_transition_${TIMESTAMP}.dump"

echo "1/3 Creating compressed PostgreSQL backup at: $BACKUP_FILE"
if [ -n "${DATABASE_URL:-}" ]; then
  pg_dump -Fc -f "$BACKUP_FILE" "$DATABASE_URL"
else
  pg_dump -Fc -f "$BACKUP_FILE"
fi
chmod 600 "$BACKUP_FILE"

echo "2/3 Verifying backup archive integrity via pg_restore --list..."
OBJECT_COUNT="$(pg_restore --list "$BACKUP_FILE" | wc -l | tr -d ' ')"
if [ ! -s "$BACKUP_FILE" ] || [ "${OBJECT_COUNT:-0}" -lt 5 ]; then
  echo "ERROR: Backup verification failed (file empty or unreadable TOC). Aborting cleanup." >&2
  exit 1
fi
echo "    Backup verified ($OBJECT_COUNT archive TOC entries)."

if [ "$AUTO_CONFIRM" != "--yes" ]; then
  read -r -p "Proceed with transaction-wrapped demo cleanup using $CLEANUP_SQL? [y/N] " REPLY
  case "$REPLY" in
    [yY][eE][sS]|[yY]) ;;
    *)
      echo "Aborted before cleanup. Backup preserved at: $BACKUP_FILE"
      exit 0
      ;;
  esac
fi

echo "3/3 Executing demo data cleanup inside transaction..."
if [ -n "${DATABASE_URL:-}" ]; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$CLEANUP_SQL"
else
  psql -v ON_ERROR_STOP=1 -f "$CLEANUP_SQL"
fi

echo "Demo cleanup completed successfully. Verified backup retained at: $BACKUP_FILE"
