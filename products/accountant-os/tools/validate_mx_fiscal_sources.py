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
        pattern = re.compile(
            r'id:\\s*"' + re.escape(source_id) + r'"[\\s\\S]{0,2400}?url:\\s*"([^"]+)"'
        )
        matches = pattern.findall(code)
        if len(matches) != 1 or matches[0] != url:
            fail(f"TypeScript source record URL does not match manifest for {source_id}.")

    if args.verify_snapshots:
        from archive_mx_fiscal_sources import load_sources, verify_archive
        summary = verify_archive(ARCHIVE, load_sources(MANIFEST), require_complete=True)
        print("SNAPSHOT_VERIFICATION=PASS")
        print(json.dumps(summary, ensure_ascii=False, sort_keys=True))

    print("RESULT=PASS_STATIC_ONLY")
    print(f"OFFICIAL_SOURCE_MANIFESTS={len(sources)}")
    print("ARCHIVE_BYTES_CAPTURED=" + ("VERIFIED" if args.verify_snapshots else "NOT_CHECKED"))
    print("LEGAL_REVIEW=STILL_REQUIRED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
