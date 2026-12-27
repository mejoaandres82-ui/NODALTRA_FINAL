#!/usr/bin/env python3
"""Validate the official Mexico fiscal source manifest against source-indexed API packs."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "specification" / "source-archive" / "mexico"
MANIFEST = ARCHIVE / "sources.json"
API = ROOT / "apps" / "api" / "src"
MODULES = [API / "mx-fiscal-2026.ts", API / "mx-fiscal-2027.ts"]
ALLOWED_HOSTS = {
    "sat.gob.mx", "www.sat.gob.mx",
    "dof.gob.mx", "www.dof.gob.mx",
    "inegi.org.mx", "www.inegi.org.mx",
}
EXPECTED_SOURCE_IDS = {
    "SAT_RMF_2026_INDEX",
    "SAT_RMF_5TH_2026",
    "DOF_RFA_2026",
    "DOF_CFF_REFORM_2025",
    "SAT_ANEXO_29_2ND_MOD_2026",
    "DOF_LISR_REFORM_2027",
    "DOF_LIF_2027",
    "INEGI_UMA_2026",
    "DOF_LIF_2026",
    "INEGI_UMA_2025",
    "SAT_RMF_2026_BASE",
    "SAT_RMF_NORMATIVITY_HOME",
}


def fail(message: str) -> None:
    raise SystemExit("RESULT=FAIL " + message)


def load_manifest() -> dict:
    try:
        value = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        fail(f"Cannot read official source manifest: {exc}")
    if value.get("schemaVersion") != 1 or not isinstance(value.get("sources"), list):
        fail("Manifest schemaVersion/sources are invalid.")
    return value


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-snapshots", action="store_true")
    parser.add_argument("--verify-api-bindings", action="store_true")
    args = parser.parse_args()

    manifest = load_manifest()
    sources = manifest["sources"]
    ids = [source.get("id") for source in sources]
    if len(ids) != len(set(ids)):
        fail("Duplicate official source ids in manifest.")
    if set(ids) != EXPECTED_SOURCE_IDS:
        fail("Official source ids differ: " + ", ".join(sorted(set(ids) ^ EXPECTED_SOURCE_IDS)))

    modules = [path.read_text(encoding="utf-8") for path in MODULES]
    code = "\n".join(modules)
    for source in sources:
        source_id = source["id"]
        url = source["sourceUrl"]
        parsed = urlsplit(url)
        host = (parsed.hostname or "").lower()
        try:
            port = parsed.port
        except ValueError:
            fail(f"Invalid port in source URL for {source_id}.")
        if parsed.scheme != "https" or host not in ALLOWED_HOSTS or port is not None \
                or parsed.username is not None or parsed.password is not None or parsed.fragment:
            fail(f"Non-official, non-HTTPS or unsafe URL for {source_id}.")
        url_pattern = re.compile(
            r'id:\s*"' + re.escape(source_id) + r'"[\s\S]{0,2400}?url:\s*"([^"]+)"'
        )
        if source.get("apiBindingRequired", True):
            url_matches = url_pattern.findall(code)
            if len(url_matches) != 1 or url_matches[0] != url:
                fail(f"TypeScript source record URL does not match manifest for {source_id}.")
        elif source_id in code:
            fail(f"Source {source_id} is marked as pending API binding but is already present in the API code.")

    if args.verify_snapshots or args.verify_api_bindings:
        from archive_mx_fiscal_sources import load_sources, verify_archive
        summary = verify_archive(ARCHIVE, load_sources(MANIFEST), require_complete=False)
        missing = set(summary["missingSourceIds"])
        required_missing = [
            source["id"] for source in sources
            if source.get("apiBindingRequired", True) and source["id"] in missing
        ]
        if required_missing:
            fail("Required API source snapshots are missing: " + ", ".join(required_missing))
        pending_missing = [
            source["id"] for source in sources
            if not source.get("apiBindingRequired", True) and source["id"] in missing
        ]
        print("SNAPSHOT_VERIFICATION=PASS")
        print(json.dumps(summary, ensure_ascii=False, sort_keys=True))
        if pending_missing:
            print("PENDING_ARCHIVE_SOURCE_IDS=" + ",".join(sorted(pending_missing)))

    if args.verify_api_bindings:
        try:
            lock = json.loads((ARCHIVE / "snapshots.lock.json").read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            fail(f"Cannot read source snapshot lock for API binding verification: {exc}")
        archive_records = lock.get("snapshots", [])
        for source in sources:
            if not source.get("apiBindingRequired", True):
                continue
            source_id = source["id"]
            source_records = [entry for entry in archive_records if entry.get("sourceId") == source_id]
            if not source_records:
                fail(f"No archived snapshot is available for API source {source_id}.")
            binding_pattern = re.compile(
                r'id:\\s*"' + re.escape(source_id) + r'"[\\s\\S]{0,2400}?url:\\s*"([^"]+)"'
                r'[\\s\\S]{0,600}?snapshotSha256:\\s*"([a-f0-9]{64})"'
                r'[\\s\\S]{0,240}?snapshotPath:\\s*"([^"]+)"'
                r'[\\s\\S]{0,240}?snapshotRetrievedAtUtc:\\s*"([^"]+)"'
            )
            matches = binding_pattern.findall(code)
            if len(matches) != 1:
                fail(f"TypeScript source snapshot binding is missing or ambiguous for {source_id}.")
            bound_url, digest, snapshot_path, retrieved_at = matches[0]
            # The API deliberately pins an immutable archived version. A newer raw-byte
            # snapshot must not silently change a legally reviewed source binding.
            pinned_version_exists = any(
                bound_url == entry.get("sourceUrl")
                and digest == entry.get("sha256")
                and snapshot_path == entry.get("snapshotPath")
                and retrieved_at == entry.get("retrievedAtUtc")
                for entry in source_records
            )
            if not pinned_version_exists:
                fail(f"TypeScript source binding is not pinned to an archived SHA-256 version for {source_id}.")
        print("API_SOURCE_BINDINGS=PASS (" + str(sum(1 for source in sources if source.get("apiBindingRequired", True))) + " sources)")

    print("RESULT=PASS_STATIC_ONLY")
    print(f"OFFICIAL_SOURCE_MANIFESTS={len(sources)}")
    print("API_SOURCE_MANIFEST_BINDINGS=" + str(sum(1 for source in sources if source.get("apiBindingRequired", True))))
    print("ARCHIVE_BYTES_CAPTURED=" + ("VERIFIED" if (args.verify_snapshots or args.verify_api_bindings) else "NOT_CHECKED"))
    print("LEGAL_REVIEW=STILL_REQUIRED")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
