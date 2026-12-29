#!/usr/bin/env bash
set -Eeuo pipefail

# Production Supabase currently runs PostgreSQL 17. Ubuntu 24.04's default
# postgresql-client package is PostgreSQL 16, which cannot dump a PostgreSQL 17
# server. Install the matching major from the official PostgreSQL APT repository.
readonly pg_major="17"
readonly pgdg_key="/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc"
readonly pgdg_sources="/etc/apt/sources.list.d/pgdg.sources"
readonly client_bin="/usr/lib/postgresql/${pg_major}/bin"

if [[ -z "${GITHUB_PATH:-}" ]]; then
  echo "GITHUB_PATH is required to select the PostgreSQL ${pg_major} client for subsequent workflow steps." >&2
  exit 1
fi

sudo apt-get update
sudo apt-get install --yes --no-install-recommends ca-certificates curl age
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl --fail --silent --show-error --location \
  https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  --output "$pgdg_key"

. /etc/os-release
if [[ -z "${VERSION_CODENAME:-}" ]]; then
  echo "Unable to detect the Ubuntu release codename for the PostgreSQL APT repository." >&2
  exit 1
fi

architecture="$(dpkg --print-architecture)"
printf '%s\n' \
  'Types: deb' \
  'URIs: https://apt.postgresql.org/pub/repos/apt' \
  "Suites: ${VERSION_CODENAME}-pgdg" \
  "Architectures: ${architecture}" \
  'Components: main' \
  "Signed-By: ${pgdg_key}" \
  | sudo tee "$pgdg_sources" >/dev/null

sudo apt-get update
sudo apt-get install --yes --no-install-recommends "postgresql-client-${pg_major}"

if [[ ! -x "$client_bin/pg_dump" || ! -x "$client_bin/pg_restore" ]]; then
  echo "PostgreSQL ${pg_major} client binaries were not installed at the expected path." >&2
  exit 1
fi

pg_dump_version="$("$client_bin/pg_dump" --version)"
pg_restore_version="$("$client_bin/pg_restore" --version)"
case "$pg_dump_version" in
  "pg_dump (PostgreSQL) ${pg_major}."*) ;;
  *) echo "Expected pg_dump ${pg_major}, found: $pg_dump_version" >&2; exit 1 ;;
esac
case "$pg_restore_version" in
  "pg_restore (PostgreSQL) ${pg_major}."*) ;;
  *) echo "Expected pg_restore ${pg_major}, found: $pg_restore_version" >&2; exit 1 ;;
esac

# Prepend the versioned binary directory so backup scripts cannot fall back to
# Ubuntu's default PostgreSQL 16 client through pg_wrapper.
printf '%s\n' "$client_bin" >> "$GITHUB_PATH"
command -v age >/dev/null
printf 'Using %s and %s\n' "$pg_dump_version" "$pg_restore_version"
