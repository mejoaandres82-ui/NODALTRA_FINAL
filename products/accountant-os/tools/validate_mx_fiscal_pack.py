#!/usr/bin/env python3
"""Guard the Mexico 2026 fiscal pack against accidental activation or source drift."""
from pathlib import Path
import re
import sys
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "apps" / "api"
MODULE = API / "src" / "mx-fiscal-2026.ts"
TESTS = API / "test" / "mx-fiscal-2026.test.ts"
INDEX = API / "src" / "index.ts"
OPENAPI = ROOT / "specification" / "extensions" / "mx-fiscal-2026.openapi.yaml"
DOC = ROOT / "docs" / "MEXICO_FISCAL_BASELINE_2026.md"

errors: list[str] = []

def require(condition: bool, message: str) -> None:
    if not condition:
        errors.append(message)

def read(path: Path) -> str:
    if not path.is_file():
        errors.append("Missing required file: " + str(path.relative_to(ROOT)))
        return ""
    return path.read_text(encoding="utf-8")

module = read(MODULE)
tests = read(TESTS)
index = read(INDEX)
openapi = read(OPENAPI)
doc = read(DOC)

source_ids = [
    "SAT_RMF_2026_INDEX",
    "SAT_RMF_5TH_2026",
    "DOF_RFA_2026",
    "DOF_CFF_REFORM_2025",
    "SAT_ANEXO_29_2ND_MOD_2026",
]
rule_ids = [f"MX_RFA_2026_1_{number}_" for number in range(1, 14)]
control_ids = [
    "MX_CFF_2025_AMENDMENTS_CSD_MONITORING",
    "MX_CFF_2025_ARTICLE_49_BIS_CASE",
    "MX_CFF_2025_ARTICLES_29A_29ABIS_30B",
    "MX_RMF_2026_5TH_CHANGELOG",
    "MX_RMF_2026_ANNEX29_CFDI_VALIDATION",
]

for source_id in source_ids:
    require(source_id in module, "Missing official source record: " + source_id)
for prefix in rule_ids:
    require(prefix in module, "Missing RFA 2026 candidate: " + prefix)
for control_id in control_ids:
    require(control_id in module, "Missing cross-cutting fiscal control: " + control_id)

urls = re.findall(r'https://[^"\\s]+', module)
require(len(urls) >= 5, "Expected at least five official source URLs.")
for url in urls:
    parsed = urlparse(url.rstrip(".,"))
    host = (parsed.hostname or "").lower()
    require(parsed.scheme == "https" and (host == "gob.mx" or host.endswith(".gob.mx")),
            "Non-official or non-HTTPS source URL: " + url)

require('status: "informational_candidates_only"' in module,
        "The pack must remain informational_candidates_only.")
require('sha256Verified: false' in module,
        "The pack must not claim source hashes are verified.")
require('sourceStatus: "official_reference_located_snapshot_pending"' in module,
        "Official sources must remain pending archival until source bytes are hashed.")
require('status: "candidate_requires_professional_validation"' in module,
        "Fiscal candidates must require professional validation.")
require('activationPolicy:' in module and 'third person' in module,
        "Activation policy must retain independent verification and third-person approval.")
require('professionalEligibilityConfirmed !== true' in module,
        "Arithmetic previews must require professional eligibility confirmation.")
require('postingOrFilingPerformed: false' in module,
        "Previews must explicitly confirm no posting or filing.")
require('estimatedFourPercentWithholdingCents: null' in module,
        "RFA 1.4 must not estimate 4% where the worker-day limit is exceeded.")
require('paymentMixWithinLimit = alternativeBig * 10000n <= totalBig * 1500n' in module,
        "RFA 1.9 must compare the 15% threshold without lossy rounding.")
require('const current = grouped.get(key)' in module,
        "RFA 1.4 must aggregate payments by worker and day before applying the daily limit.")

require('MX_FISCAL_2026_RULEPACK' in index and '/api/v1/fiscal/mx/2026/rule-pack' in index,
        "Authenticated read-only fiscal rule-pack route is missing.")
require('getMexicoFiscal2026RulePack' in openapi,
        "Mexico fiscal OpenAPI operation is missing.")
require('previewRfa2026Rule12' in tests and 'previewRfa2026Rule14' in tests
        and 'checkRfa2026Rule18' in tests and 'checkRfa2026Rule19' in tests,
        "One or more AGAPES arithmetic/control test suites are missing.")
require('2027-02-15' in module and '2026-12-18' in module and '2027-01-04' in module,
        "Required 2026/2027 fiscal calendar entries are missing.")
require('snapshot pending' in doc.lower() or 'snapshot' in doc.lower(),
        "The normative baseline document must explain source archival and hash review.")

if errors:
    print("RESULT=FAIL")
    print("\\n".join(errors))
    sys.exit(1)

print("RESULT=PASS_STATIC_ONLY")
print("OFFICIAL_SOURCE_RECORDS=5")
print("RFA_2026_CANDIDATES=13")
print("CROSS_CUTTING_CONTROLS=5")
print("NOTE=This static check does not approve legal interpretation, verify source snapshots or certify tax calculations.")
