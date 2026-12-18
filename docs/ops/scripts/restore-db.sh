#!/usr/bin/env bash
set -euo pipefail

DUMP_PATH="${1:-}"
if [[ -z "$DUMP_PATH" || ! -f "$DUMP_PATH" ]]; then
  echo "Usage: $0 <path-to.dump>" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO_ROOT/backend/.env}"

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-akasavani}"
DB_USER="${DB_USER:-postgres}"

export PGPASSWORD="$DB_PASSWORD"
echo "Restoring $DUMP_PATH into $DB_NAME@$DB_HOST:$DB_PORT ..."
pg_restore -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
  --clean --if-exists --no-owner --no-acl "$DUMP_PATH" || true
unset PGPASSWORD

echo "Next: cd backend && npm run migrate"
