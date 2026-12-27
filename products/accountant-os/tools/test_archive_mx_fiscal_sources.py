import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from tools.archive_mx_fiscal_sources import (
    ArchiveError,
    archive_payload,
    load_sources,
    validate_official_url,
    verify_archive,
)

PRODUCT_ROOT = Path(__file__).resolve().parents[1]
SOURCE_MANIFEST = PRODUCT_ROOT / "specification" / "source-archive" / "mexico" / "sources.json"


class OfficialSourceArchiveTests(unittest.TestCase):
    def test_manifest_contains_twelve_unique_official_source_records(self):
        sources = load_sources(SOURCE_MANIFEST)
        ids = [source["id"] for source in sources]
        self.assertEqual(len(ids), 12)
        self.assertEqual(len(set(ids)), len(ids))
        self.assertIn("DOF_RFA_2026", ids)
        self.assertIn("DOF_LIF_2026", ids)
        self.assertIn("DOF_LIF_2027", ids)
        self.assertIn("INEGI_UMA_2025", ids)
        self.assertIn("SAT_RMF_2026_BASE", ids)
        self.assertIn("SAT_RMF_NORMATIVITY_HOME", ids)
        self.assertIn("INEGI_UMA_2026", ids)
        pending = {source["id"] for source in sources if not source.get("apiBindingRequired", True)}
        self.assertEqual(pending, {"DOF_LIF_2026", "INEGI_UMA_2025", "SAT_RMF_2026_BASE", "SAT_RMF_NORMATIVITY_HOME"})

    def test_url_allowlist_accepts_exact_sat_dof_and_inegi_hosts(self):
        for value in (
            "https://www.sat.gob.mx/normatividad/index.html",
            "https://dof.gob.mx/nota_detalle.php?codigo=1&fecha=01/01/2026",
            "https://www.inegi.org.mx/temas/uma/",
        ):
            self.assertEqual(validate_official_url(value), value)

    def test_url_allowlist_rejects_deceptive_hosts_credentials_ports_and_fragments(self):
        for value in (
            "http://www.sat.gob.mx/document.pdf",
            "https://sat.gob.mx.evil.example/document.pdf",
            "https://evil-inegi.org.mx/temas/uma/",
            "https://www.inegi.org.mx:8443/temas/uma/",
            "https://www.inegi.org.mx:badport/temas/uma/",
            "https://user:password@dof.gob.mx/nota",
            "https://dof.gob.mx/nota#fragment",
        ):
            with self.subTest(value=value):
                with self.assertRaises(ArchiveError):
                    validate_official_url(value)

    def test_content_addressed_capture_is_idempotent_and_append_only(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = {
                "id": "DOF_RFA_2026",
                "authority": "DOF",
                "officialReference": "RFA 2026",
                "sourceUrl": "https://dof.gob.mx/nota_detalle.php?codigo=5780249&fecha=17/02/2026",
                "format": "html",
                "maxBytes": 100000,
            }
            first_payload = b"<!doctype html><html><head></head><body>version one</body></html>"
            first_sha = hashlib.sha256(first_payload).hexdigest()
            first = archive_payload(
                root, source, first_payload, source["sourceUrl"], "text/html", "2026-12-27T00:00:00Z"
            )
            self.assertTrue(first["newSnapshot"])
            self.assertEqual(first["sha256"], first_sha)

            repeated = archive_payload(
                root, source, first_payload, source["sourceUrl"], "text/html", "2026-12-27T00:05:00Z"
            )
            self.assertFalse(repeated["newSnapshot"])
            self.assertEqual(repeated["snapshotPath"], first["snapshotPath"])

            second_payload = b"<!doctype html><html><body>version two</body></html>"
            second = archive_payload(
                root, source, second_payload, source["sourceUrl"], "text/html", "2026-12-28T00:00:00Z"
            )
            self.assertTrue(second["newSnapshot"])
            self.assertNotEqual(first["sha256"], second["sha256"])
            self.assertTrue((root / first["snapshotPath"]).is_file())
            self.assertTrue((root / second["snapshotPath"]).is_file())

            summary = verify_archive(root, [source], require_complete=True)
            self.assertEqual(summary["sourceCount"], 1)
            self.assertEqual(summary["snapshotCount"], 2)
            self.assertEqual(summary["legalVerificationStatus"], "pending_independent_professional_review")

    def test_verifier_detects_tampering_after_capture(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = {
                "id": "DOF_RFA_2026",
                "authority": "DOF",
                "officialReference": "RFA 2026",
                "sourceUrl": "https://dof.gob.mx/nota_detalle.php?codigo=5780249&fecha=17/02/2026",
                "format": "html",
                "maxBytes": 100000,
            }
            payload = b"<!doctype html><html><body>official bytes</body></html>"
            result = archive_payload(
                root, source, payload, source["sourceUrl"], "text/html", "2026-12-27T00:00:00Z"
            )
            path = root / result["snapshotPath"]
            path.write_bytes(payload + b"tampered")
            with self.assertRaisesRegex(ArchiveError, "SHA-256/length mismatch"):
                verify_archive(root, [source], require_complete=True)

    def test_verifier_rejects_non_content_addressed_lock_paths(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = {
                "id": "DOF_RFA_2026",
                "authority": "DOF",
                "officialReference": "RFA 2026",
                "sourceUrl": "https://dof.gob.mx/nota_detalle.php?codigo=5780249&fecha=17/02/2026",
                "format": "html",
                "maxBytes": 100000,
            }
            payload = b"<!doctype html><html><body>immutable source</body></html>"
            result = archive_payload(
                root, source, payload, source["sourceUrl"], "text/html", "2026-12-27T00:00:00Z"
            )
            lock_file = root / "snapshots.lock.json"
            lock = json.loads(lock_file.read_text(encoding="utf-8"))
            lock["snapshots"][0]["snapshotPath"] = "snapshots/DOF_RFA_2026/renamed.html"
            lock_file.write_text(json.dumps(lock), encoding="utf-8")
            with self.assertRaisesRegex(ArchiveError, "content-addressed"):
                verify_archive(root, [source], require_complete=True)

    def test_archive_rejects_wrong_document_signature_and_content_type(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = {
                "id": "SAT_RMF_5TH_2026",
                "authority": "SAT",
                "officialReference": "RMF fifth amendment",
                "sourceUrl": "https://www.sat.gob.mx/document.pdf",
                "format": "pdf",
                "maxBytes": 100000,
            }
            with self.assertRaisesRegex(ArchiveError, "PDF signature"):
                archive_payload(root, source, b"<html>not a PDF</html>", source["sourceUrl"], "text/html", "2026-12-27T00:00:00Z")
            with self.assertRaisesRegex(ArchiveError, "content type"):
                archive_payload(root, source, b"%PDF-1.7 fake bytes", source["sourceUrl"], "text/html", "2026-12-27T00:00:00Z")


if __name__ == "__main__":
    unittest.main()
