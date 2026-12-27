#!/usr/bin/env python3
"""Append-only capture and SHA-256 verification of official Mexico fiscal sources.

This archives bytes only from an exact allowlist of SAT, DOF and INEGI HTTPS hosts.
A successful hash check proves byte integrity, not legal interpretation or approval.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

PRODUCT_ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_ROOT = PRODUCT_ROOT / "specification" / "source-archive" / "mexico"
DEFAULT_SOURCE_MANIFEST = ARCHIVE_ROOT / "sources.json"
DEFAULT_LOCK_FILE = ARCHIVE_ROOT / "snapshots.lock.json"
ALLOWED_HOSTS = {
    "sat.gob.mx",
    "www.sat.gob.mx",
    "dof.gob.mx",
    "www.dof.gob.mx",
    "inegi.org.mx",
    "www.inegi.org.mx",
}
SOURCE_ID_RE = re.compile(r"^[A-Z0-9_]{3,80}$")
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
USER_AGENT = "NODALTRA-Official-Normative-Source-Archive/1.0 (+https://github.com/mejoaandres82-ui/NODALTRA_FINAL)"


class ArchiveError(RuntimeError):
    """Raised when a source cannot be captured or its archive cannot be verified."""


def validate_official_url(value: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ArchiveError("Source URL is required.")
    parsed = urlsplit(value)
    host = (parsed.hostname or "").lower()
    try:
        port = parsed.port
    except ValueError as exc:
        raise ArchiveError("Source URL contains an invalid port.") from exc
    if (
        parsed.scheme != "https"
        or host not in ALLOWED_HOSTS
        or port is not None
        or parsed.username is not None
        or parsed.password is not None
        or parsed.fragment
    ):
        raise ArchiveError("Only HTTPS URLs on exact SAT, DOF or INEGI hosts are permitted.")
    return value


class SafeRedirectHandler(HTTPRedirectHandler):
    """Validate every redirect target before urllib follows it."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        validate_official_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def load_sources(path: Path = DEFAULT_SOURCE_MANIFEST) -> list[dict[str, Any]]:
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ArchiveError(f"Cannot read source manifest: {exc}") from exc

    if document.get("schemaVersion") != 1 or not isinstance(document.get("sources"), list):
        raise ArchiveError("Source manifest schemaVersion/sources are invalid.")

    seen: set[str] = set()
    for source in document["sources"]:
        source_id = source.get("id")
        if not isinstance(source_id, str) or not SOURCE_ID_RE.fullmatch(source_id):
            raise ArchiveError("Every source needs a safe uppercase source id.")
        if source_id in seen:
            raise ArchiveError(f"Duplicate source id: {source_id}")
        seen.add(source_id)
        validate_official_url(source.get("sourceUrl", ""))
        if source.get("format") not in {"html", "pdf"}:
            raise ArchiveError(f"Unsupported format for {source_id}.")
        max_bytes = source.get("maxBytes")
        if not isinstance(max_bytes, int) or max_bytes <= 0 or max_bytes > 20_000_000:
            raise ArchiveError(f"maxBytes must be within 1..20,000,000 for {source_id}.")
        for field in ("authority", "officialReference"):
            if not isinstance(source.get(field), str) or not source[field].strip():
                raise ArchiveError(f"{field} is required for {source_id}.")
    if not seen:
        raise ArchiveError("At least one official source must be configured.")
    return document["sources"]


def sniff_document(payload: bytes, expected_format: str) -> str:
    if not payload:
        raise ArchiveError("Downloaded source is empty.")
    if expected_format == "pdf":
        if not payload.startswith(b"%PDF-"):
            raise ArchiveError("Expected a PDF signature, received different content.")
        return "pdf"
    prefix = payload[:32768].lstrip(b"\\xef\\xbb\\xbf \\r\\n\\t").lower()
    if b"<html" not in prefix and b"<!doctype html" not in prefix and b"<head" not in prefix:
        raise ArchiveError("Expected an HTML document signature, received different content.")
    return "html"


def validate_content_type(expected_format: str, content_type: str) -> None:
    normalized = (content_type or "").split(";", 1)[0].strip().lower()
    allowed = (
        {"application/pdf", "application/octet-stream"}
        if expected_format == "pdf"
        else {"text/html", "application/xhtml+xml", "text/plain"}
    )
    if normalized not in allowed:
        raise ArchiveError(f"Unexpected content type {normalized or '<missing>'} for {expected_format} source.")

def fetch_source(source: dict[str, Any], timeout_seconds: int = 35) -> dict[str, Any]:
    source_url = validate_official_url(source["sourceUrl"])
    request = Request(
        source_url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/pdf,text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
            "Accept-Encoding": "identity",
        },
        method="GET",
    )
    opener = build_opener(SafeRedirectHandler())
    try:
        response = opener.open(request, timeout=timeout_seconds)
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        raise ArchiveError(f"Download failed for {source['id']}: {exc}") from exc

    with response:
        status = getattr(response, "status", 200)
        if status != 200:
            raise ArchiveError(f"Unexpected HTTP status {status} for {source['id']}.")
        final_url = validate_official_url(response.geturl())
        content_type = response.headers.get_content_type().lower()
        content_length_header = response.headers.get("Content-Length")
        max_bytes = source["maxBytes"]
        if content_length_header:
            try:
                content_length = int(content_length_header)
            except ValueError as exc:
                raise ArchiveError(f"Invalid Content-Length for {source['id']}.") from exc
            if content_length < 0 or content_length > max_bytes:
                raise ArchiveError(f"Source {source['id']} exceeds its configured size limit.")
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = response.read(65536)
            if not chunk:
                break
            total += len(chunk)
            if total > max_bytes:
                raise ArchiveError(f"Source {source['id']} exceeded its configured size limit.")
            chunks.append(chunk)
        payload = b"".join(chunks)
        sniff_document(payload, source["format"])
        validate_content_type(source["format"], content_type)

        return {
            "payload": payload,
            "finalUrl": final_url,
            "contentType": content_type,
            "etag": response.headers.get("ETag"),
            "lastModified": response.headers.get("Last-Modified"),
        }


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def atomic_write(path: Path, payload: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(prefix=".snapshot-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as file_handle:
            file_handle.write(payload)
            file_handle.flush()
            os.fsync(file_handle.fileno())
        os.replace(temporary_name, path)
    except Exception:
        try:
            os.unlink(temporary_name)
        except OSError:
            pass
        raise


def read_lock(lock_file: Path) -> dict[str, Any]:
    if not lock_file.exists():
        return {
            "schemaVersion": 1,
            "archiveId": "MX-FISCAL-OFFICIAL-SOURCES",
            "policy": "append_only_content_addressed",
            "legalVerificationStatus": "pending_independent_professional_review",
            "snapshots": [],
        }
    try:
        lock = json.loads(lock_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ArchiveError(f"Cannot read snapshot lock: {exc}") from exc
    if lock.get("schemaVersion") != 1 or not isinstance(lock.get("snapshots"), list):
        raise ArchiveError("Snapshot lock schema is invalid.")
    return lock


def write_lock(lock_file: Path, lock: dict[str, Any]) -> None:
    lock_file.parent.mkdir(parents=True, exist_ok=True)
    encoded = (json.dumps(lock, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")
    atomic_write(lock_file, encoded)


def archive_payload(
    archive_root: Path,
    source: dict[str, Any],
    payload: bytes,
    final_url: str,
    content_type: str,
    retrieved_at: str,
    etag: str | None = None,
    last_modified: str | None = None,
) -> dict[str, Any]:
    source_id = source["id"]
    if not SOURCE_ID_RE.fullmatch(source_id):
        raise ArchiveError("Unsafe source id.")
    source_url = validate_official_url(source["sourceUrl"])
    validate_official_url(final_url)
    extension = sniff_document(payload, source["format"])
    validate_content_type(source["format"], content_type)
    if len(payload) > source["maxBytes"]:
        raise ArchiveError("Payload exceeds configured source size limit.")
    digest = hashlib.sha256(payload).hexdigest()
    relative_path = Path("snapshots") / source_id / f"{digest}.{extension}"
    target = (archive_root / relative_path).resolve()
    if not target.is_relative_to(archive_root.resolve()):
        raise ArchiveError("Snapshot output path escapes the archive directory.")

    if target.exists():
        if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
            raise ArchiveError("Existing content-addressed snapshot failed SHA-256 verification.")
    else:
        atomic_write(target, payload)

    lock_file = archive_root / "snapshots.lock.json"
    lock = read_lock(lock_file)
    existing = {
        (entry.get("sourceId"), entry.get("sha256"))
        for entry in lock["snapshots"]
    }
    if (source_id, digest) not in existing:
        lock["snapshots"].append({
            "sourceId": source_id,
            "authority": source["authority"],
            "officialReference": source["officialReference"],
            "sourceUrl": source_url,
            "finalUrl": final_url,
            "sha256": digest,
            "byteLength": len(payload),
            "contentType": content_type,
            "retrievedAtUtc": retrieved_at,
            "etag": etag,
            "lastModified": last_modified,
            "snapshotPath": relative_path.as_posix(),
            "status": "archived_integrity_hash_recorded_legal_review_pending",
        })
        write_lock(lock_file, lock)
    return {
        "sourceId": source_id,
        "sha256": digest,
        "byteLength": len(payload),
        "snapshotPath": relative_path.as_posix(),
        "newSnapshot": (source_id, digest) not in existing,
    }


def verify_archive(archive_root: Path, sources: list[dict[str, Any]], require_complete: bool = True) -> dict[str, Any]:
    lock_file = archive_root / "snapshots.lock.json"
    if not lock_file.is_file():
        raise ArchiveError("Snapshot lock is missing; capture the official source bytes first.")
    lock = read_lock(lock_file)
    source_by_id = {source["id"]: source for source in sources}
    latest_by_id: dict[str, int] = {}
    seen_snapshot_keys: set[tuple[str, str]] = set()
    for index, entry in enumerate(lock["snapshots"]):
        source_id = entry.get("sourceId")
        digest = entry.get("sha256")
        snapshot_path = entry.get("snapshotPath")
        if source_id not in source_by_id or not isinstance(digest, str) or not SHA256_RE.fullmatch(digest):
            raise ArchiveError("Snapshot lock contains an unknown source id or malformed SHA-256.")
        snapshot_key = (source_id, digest)
        if snapshot_key in seen_snapshot_keys:
            raise ArchiveError("Snapshot lock contains a duplicate source/hash record.")
        seen_snapshot_keys.add(snapshot_key)
        expected_relative_path = (
            Path("snapshots") / source_id / f"{digest}.{source_by_id[source_id]['format']}"
        )
        if not isinstance(snapshot_path, str) or Path(snapshot_path).as_posix() != expected_relative_path.as_posix():
            raise ArchiveError("Snapshot path must be content-addressed by source id and SHA-256.")
        if Path(snapshot_path).is_absolute() or ".." in Path(snapshot_path).parts:
            raise ArchiveError("Snapshot lock contains an unsafe snapshot path.")
        path = (archive_root / snapshot_path).resolve()
        if not path.is_relative_to(archive_root.resolve()) or not path.is_file():
            raise ArchiveError(f"Archived source file is missing or escapes archive root: {snapshot_path}")
        payload = path.read_bytes()
        actual = hashlib.sha256(payload).hexdigest()
        if actual != digest or len(payload) != entry.get("byteLength"):
            raise ArchiveError(f"SHA-256/length mismatch for snapshot {snapshot_path}.")
        validate_official_url(entry.get("sourceUrl", ""))
        validate_official_url(entry.get("finalUrl", ""))
        sniff_document(payload, source_by_id[source_id]["format"])
        validate_content_type(source_by_id[source_id]["format"], entry.get("contentType", ""))
        latest_by_id[source_id] = index

    missing = sorted(set(source_by_id) - set(latest_by_id))
    if require_complete and missing:
        raise ArchiveError("Official source snapshots are missing for: " + ", ".join(missing))
    return {
        "sourceCount": len(source_by_id),
        "snapshotCount": len(lock["snapshots"]),
        "missingSourceIds": missing,
        "legalVerificationStatus": lock.get("legalVerificationStatus", "pending_independent_professional_review"),
    }


def capture_all(sources: list[dict[str, Any]], archive_root: Path) -> list[dict[str, Any]]:
    captured: list[dict[str, Any]] = []
    for source in sources:
        response = fetch_source(source)
        result = archive_payload(
            archive_root=archive_root,
            source=source,
            payload=response["payload"],
            final_url=response["finalUrl"],
            content_type=response["contentType"],
            retrieved_at=utc_now_iso(),
            etag=response["etag"],
            last_modified=response["lastModified"],
        )
        captured.append(result)
        print(f"CAPTURED {result['sourceId']} sha256={result['sha256']} bytes={result['byteLength']} new={result['newSnapshot']}")
    verify_archive(archive_root, sources, require_complete=True)
    return captured


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true", help="Verify archived bytes and lock hashes without network access.")
    parser.add_argument("--archive-root", type=Path, default=ARCHIVE_ROOT)
    parser.add_argument("--source-manifest", type=Path, default=DEFAULT_SOURCE_MANIFEST)
    args = parser.parse_args()
    try:
        sources = load_sources(args.source_manifest)
        if args.verify_only:
            summary = verify_archive(args.archive_root, sources, require_complete=True)
        else:
            capture_all(sources, args.archive_root)
            summary = verify_archive(args.archive_root, sources, require_complete=True)
    except ArchiveError as exc:
        print(f"RESULT=FAIL {exc}", file=sys.stderr)
        return 1
    print("RESULT=PASS")
    print(json.dumps(summary, ensure_ascii=False, sort_keys=True))
    print("LEGAL_REVIEW=STILL_REQUIRED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
