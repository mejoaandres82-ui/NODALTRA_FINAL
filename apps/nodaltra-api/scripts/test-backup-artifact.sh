#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin" "$TMP/work" "$TMP/backup-output"
cat > "$TMP/bin/pg_dump" <<'MOCK'
#!/usr/bin/env bash
[[ -z "${MOCK_PG_DUMP_MARKER:-}" ]] || touch "$MOCK_PG_DUMP_MARKER"
for arg in "$@"; do
  case "$arg" in
    --file=*) printf 'mock-postgres-custom-archive' > "${arg#--file=}" ;;
  esac
done
MOCK
cat > "$TMP/bin/pg_isready" <<'MOCK'
#!/usr/bin/env bash
[[ "${MOCK_PG_ISREADY_FAIL:-0}" != "1" ]]
MOCK
cat > "$TMP/bin/pg_restore" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
cat > "$TMP/bin/age" <<'MOCK'
#!/usr/bin/env bash
out=""
input=""
while (($#)); do
  case "$1" in
    --output) out="$2"; shift 2 ;;
    --recipient|--identity) shift 2 ;;
    --decrypt) shift ;;
    *) input="$1"; shift ;;
  esac
done
[[ -n "$out" && -n "$input" ]]
cp "$input" "$out"
MOCK
chmod +x "$TMP/bin/"*
cd "$TMP/work"
export PATH="$TMP/bin:$PATH"
export NODALTRA_BACKUP_ALLOW_TEST_DATABASE=1
export SUPABASE_BACKUP_DATABASE_URL="postgresql://backup-user:mock-password@localhost:5432/postgres?sslmode=disable"
export NODALTRA_BACKUP_AGE_RECIPIENT="age1mockrecipient"
export MOCK_PG_DUMP_MARKER="$TMP/pg-dump-called"
# An invalid value must fail before pg_isready/pg_dump can attempt a local socket.
SUPABASE_BACKUP_DATABASE_URL="nodaltra_test" bash "$ROOT/scripts/backup-postgres-to-artifact.sh" >"$TMP/invalid.out" 2>&1 && {
  echo "Invalid connection string was unexpectedly accepted." >&2
  exit 1
}
[[ ! -e "$MOCK_PG_DUMP_MARKER" ]] || {
  echo "pg_dump ran after an invalid connection string." >&2
  exit 1
}
# Even with test mode enabled, remote endpoints must be rejected.
SUPABASE_BACKUP_DATABASE_URL="postgresql://backup-user:mock-password@db.example.invalid:5432/postgres?sslmode=require" bash "$ROOT/scripts/backup-postgres-to-artifact.sh" >"$TMP/remote.out" 2>&1 && {
  echo "A remote backup endpoint was unexpectedly accepted in test mode." >&2
  exit 1
}
[[ ! -e "$MOCK_PG_DUMP_MARKER" ]] || {
  echo "pg_dump ran for a remote test endpoint." >&2
  exit 1
}
# A syntactically valid local URI with an unavailable endpoint must fail at the explicit readiness gate.
MOCK_PG_ISREADY_FAIL=1 bash "$ROOT/scripts/backup-postgres-to-artifact.sh" >"$TMP/not-ready.out" 2>&1 && {
  echo "Unavailable database endpoint was unexpectedly accepted." >&2
  exit 1
}
[[ ! -e "$MOCK_PG_DUMP_MARKER" ]] || {
  echo "pg_dump ran before PostgreSQL readiness succeeded." >&2
  exit 1
}
unset MOCK_PG_ISREADY_FAIL
export NODALTRA_BACKUP_OUTPUT_DIR="$TMP/backup-output"
bash "$ROOT/scripts/backup-postgres-to-artifact.sh" >/dev/null
printf 'offline-test-identity' > "$TMP/identity.txt"
export RESTORE_DATABASE_URL="postgresql://disposable.invalid/postgres"
export BACKUP_ARTIFACT_DIR="$TMP/backup-output"
export NODALTRA_AGE_IDENTITY_FILE="$TMP/identity.txt"
export RESTORE_CONFIRMATION="RESTORE_TO_EMPTY_OR_DISPOSABLE_DATABASE"
bash "$ROOT/scripts/restore-postgres-from-artifact.sh" >/dev/null

backup_file="$(python3 - "$TMP/backup-output/manifest.json" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as handle:
    print(json.load(handle)["file"])
PY
)"
printf 'tampered' >> "$TMP/backup-output/$backup_file"
if bash "$ROOT/scripts/restore-postgres-from-artifact.sh" >/dev/null 2>&1; then
  echo "Tampered backup was incorrectly accepted." >&2
  exit 1
fi
echo "Backup artifact tests passed: creation, restore gate, and tamper rejection."
