#!/usr/bin/env bash
set -Eeuo pipefail

# Production Supabase runs PostgreSQL 17. Ubuntu 24.04's default
# postgresql-client package is PostgreSQL 16, which cannot dump a PostgreSQL 17
# server. Install the matching major from the official PostgreSQL APT repository.
readonly pg_major="17"
readonly pgdg_key="/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc"
readonly pgdg_sources="/etc/apt/sources.list.d/pgdg.sources"
readonly client_bin="/usr/lib/postgresql/${pg_major}/bin"

# The repository variable uses a post-quantum age recipient (age1pq1...).
# Ubuntu 24.04's packaged age is too old and shells out to age-plugin-pq,
# which is not installed. Pin the official upstream age release with native PQ.
readonly age_version="1.4.0"
readonly age_archive="age-v${age_version}-linux-amd64.tar.gz"
readonly age_archive_sha256="63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd"
readonly age_release_url="https://github.com/FiloSottile/age/releases/download/v${age_version}/${age_archive}"
readonly age_install_dir="/usr/local/bin"

if [[ -z "${GITHUB_PATH:-}" ]]; then
  echo "GITHUB_PATH is required to select PostgreSQL ${pg_major} and age ${age_version} for subsequent workflow steps." >&2
  exit 1
fi

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

sudo apt-get update
sudo apt-get install --yes --no-install-recommends ca-certificates curl
sudo install -d /usr/share/postgresql-common/pgdg "$age_install_dir"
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

curl --fail --silent --show-error --location --retry 3 \
  "$age_release_url" \
  --output "$workdir/$age_archive"
printf '%s  %s\n' "$age_archive_sha256" "$workdir/$age_archive" | sha256sum --check --status
mkdir "$workdir/age"
tar --extract --gzip --file "$workdir/$age_archive" --directory "$workdir/age"

age_bin="$(find "$workdir/age" -type f -name age -perm /111 -print -quit)"
age_keygen_bin="$(find "$workdir/age" -type f -name age-keygen -perm /111 -print -quit)"
if [[ -z "$age_bin" || -z "$age_keygen_bin" ]]; then
  echo "The verified age release archive did not contain age and age-keygen executables." >&2
  exit 1
fi
sudo install --mode=0755 "$age_bin" "$age_install_dir/age"
sudo install --mode=0755 "$age_keygen_bin" "$age_install_dir/age-keygen"

age_version_output="$("$age_install_dir/age" --version)"
if [[ "$age_version_output" != "v${age_version}" ]]; then
  echo "Expected age v${age_version}, found: $age_version_output" >&2
  exit 1
fi

# Prepend versioned binaries so later workflow steps cannot fall back to
# Ubuntu's PostgreSQL 16 client or its old age package.
export PATH="$age_install_dir:$client_bin:$PATH"
printf '%s\n' "$age_install_dir" "$client_bin" >> "$GITHUB_PATH"

[[ "$(command -v age)" == "$age_install_dir/age" ]]
[[ "$(command -v age-keygen)" == "$age_install_dir/age-keygen" ]]
[[ "$(command -v pg_dump)" == "$client_bin/pg_dump" ]]
printf 'Using %s, %s and %s\n' "$pg_dump_version" "$pg_restore_version" "$age_version_output"
