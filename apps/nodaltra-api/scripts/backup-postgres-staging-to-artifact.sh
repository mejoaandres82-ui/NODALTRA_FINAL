#!/usr/bin/env bash
set -Eeuo pipefail

: "${SUPABASE_STAGING_BACKUP_DATABASE_URL:?SUPABASE_STAGING_BACKUP_DATABASE_URL is required}"
: "${NODALTRA_STAGING_BACKUP_AGE_RECIPIENT:?NODALTRA_STAGING_BACKUP_AGE_RECIPIENT is required}"
OUT_DIR="${NODALTRA_STAGING_BACKUP_OUTPUT_DIR:-backup-output}"
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
filename="nodaltra-staging-postgres-${timestamp}.dump.age"
dump="$workdir/database.dump"
encrypted="$OUT_DIR/$filename"

# Validate connection syntax before libpq can fall back to a local Unix socket.
python3 - "$SUPABASE_STAGING_BACKUP_DATABASE_URL" <<'PY'
import os
import sys
from urllib.parse import parse_qs, urlsplit

raw = sys.argv[1]
try:
    parsed = urlsplit(raw)
    port = parsed.port
    query = parse_qs(parsed.query)
except ValueError:
    raise SystemExit("SUPABASE_STAGING_BACKUP_DATABASE_URL must be a valid PostgreSQL URI; the secret value is never printed.")

placeholders = ("YOUR-PASSWORD", "YOUR_DATABASE_URL", "PROJECT_REF", "[", "]")
valid_scheme = parsed.scheme in ("postgresql", "postgres")
valid_endpoint = bool(parsed.hostname and parsed.path.strip("/"))
valid_user = bool(parsed.username)
sslmode = query.get("sslmode", [""])[0].lower()
host = (parsed.hostname or "").lower()
local_host = host in ("localhost", "127.0.0.1", "::1")
valid_tls = sslmode in ("require", "verify-ca", "verify-full")
valid_local_test = local_host and sslmode == "disable"
has_placeholder = any(token in raw for token in placeholders)
project_ref = "xsiwxnjrfnnlujgfctsn"
direct_production_host = host == f"db.{project_ref}.supabase.co"
production_pooler_user = (host.endswith(".pooler.supabase.com")
                          and (parsed.username or "") == f"postgres.{project_ref}")
production_endpoint = direct_production_host or production_pooler_user
allow_test_endpoint = os.environ.get("NODALTRA_BACKUP_ALLOW_TEST_DATABASE") == "1"
test_endpoint = allow_test_endpoint and local_host and valid_endpoint and valid_user and valid_local_test
valid_port = port == 5432
test_database = (allow_test_endpoint and local_host
                 and parsed.path.strip("/").startswith("nodaltra_staging_backup_"))
valid_database = parsed.path == "/postgres" or test_database
if not (valid_scheme and valid_endpoint and valid_user and (valid_tls or valid_local_test) and
        (production_endpoint or test_endpoint) and valid_port and valid_database and not has_placeholder):
    raise SystemExit(
        "Backup stopped before pg_dump: SUPABASE_STAGING_BACKUP_DATABASE_URL must be a complete "
        "production Supabase URI for project xsiwxnjrfnnlujgfctsn (direct db.<project>.supabase.co "
        "with user postgres, or pooler with user postgres.<project-ref>), port 5432, database postgres, "
        "and TLS. This blocks accidental backups of staging/other projects. Update the GitHub Secret; "
        "never paste it into logs or chat."
    )
PY

if ! PGCONNECT_TIMEOUT=15 pg_isready --dbname="$SUPABASE_STAGING_BACKUP_DATABASE_URL" --timeout=10 --quiet; then
  echo "Backup stopped: PostgreSQL endpoint did not become ready within the connection timeout. The URI value was not logged." >&2
  exit 1
fi

PGCONNECT_TIMEOUT=15 pg_dump --dbname="$SUPABASE_STAGING_BACKUP_DATABASE_URL" --format=custom --no-owner --no-acl --file="$dump"
pg_restore --list "$dump" >/dev/null
age --recipient "$NODALTRA_STAGING_BACKUP_AGE_RECIPIENT" --output "$encrypted" "$dump"
rm -f "$dump"

checksum="$(sha256sum "$encrypted" | awk '{print $1}')"
size="$(wc -c < "$encrypted" | tr -d ' ')"
python3 - "$OUT_DIR/manifest.json" "$filename" "$timestamp" "$checksum" "$size" <<'PY'
import json, sys
path, filename, created, checksum, size = sys.argv[1:]
with open(path, "w", encoding="utf-8") as handle:
    json.dump({
        "service": "nodaltra-staging-postgres",
        "createdAt": created,
        "file": filename,
        "sha256": checksum,
        "encryptedBytes": int(size),
        "format": "pg_dump-custom+age"
    }, handle, separators=(",", ":"))
    handle.write("\n")
PY

# Verify the artifact locally before GitHub Actions uploads it.
python3 - "$OUT_DIR/manifest.json" "$encrypted" <<'PY'
import hashlib, json, os, sys
manifest_path, backup_path = sys.argv[1:]
with open(manifest_path, encoding="utf-8") as handle:
    manifest = json.load(handle)
digest = hashlib.sha256()
size = 0
with open(backup_path, "rb") as handle:
    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
        digest.update(chunk)
        size += len(chunk)
if os.path.basename(backup_path) != manifest["file"]:
    raise SystemExit("Backup filename does not match manifest.")
if digest.hexdigest() != manifest["sha256"] or size != manifest["encryptedBytes"]:
    raise SystemExit("Backup integrity verification failed.")
print(json.dumps({"verified": True, "encryptedBytes": size, "sha256": digest.hexdigest()}))
PY
echo "Encrypted backup ready: $encrypted"
