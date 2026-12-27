#!/usr/bin/env python3
"""Guard the Mexico 2026 fiscal pack against accidental activation or source drift."""
from pathlib import Path
import re
import sys
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "apps" / "api"
MODULE = API / "src" / "mx-fiscal-2026.ts"
MODULE_2027 = API / "src" / "mx-fiscal-2027.ts"
TESTS = API / "test" / "mx-fiscal-2026.test.ts"
TESTS_2027 = API / "test" / "mx-fiscal-2027.test.ts"
INDEX = API / "src" / "index.ts"
OPENAPI = ROOT / "specification" / "extensions" / "mx-fiscal-2026.openapi.yaml"
DOC = ROOT / "docs" / "MEXICO_FISCAL_BASELINE_2026.md"
DOC_2027 = ROOT / "docs" / "MEXICO_FISCAL_BASELINE_2027.md"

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
module_2027 = read(MODULE_2027)
tests = read(TESTS)
tests_2027 = read(TESTS_2027)
index = read(INDEX)
openapi = read(OPENAPI)
doc = read(DOC)
doc_2027 = read(DOC_2027)

source_ids = [
    "SAT_RMF_2026_INDEX",
    "SAT_RMF_5TH_2026",
    "DOF_RFA_2026",
    "DOF_CFF_REFORM_2025",
    "SAT_ANEXO_29_2ND_MOD_2026",
]
source_ids_2027 = ["DOF_LISR_REFORM_2027", "DOF_LIF_2027", "INEGI_UMA_2026"]
rule_ids = [f"MX_RFA_2026_1_{number}_" for number in range(1, 17)]
control_ids = [
    "MX_CFF_2025_AMENDMENTS_CSD_MONITORING",
    "MX_CFF_2025_ARTICLE_49_BIS_CASE",
    "MX_CFF_2025_ARTICLES_29A_29ABIS_30B",
    "MX_RMF_2026_5TH_CHANGELOG",
    "MX_RMF_2026_ANNEX29_CFDI_VALIDATION",
]

for source_id in source_ids:
    require(source_id in module, "Missing official source record: " + source_id)
for source_id in source_ids_2027:
    require(source_id in module_2027, "Missing 2027 official source record: " + source_id)
for prefix in rule_ids:
    require(prefix in module, "Missing RFA 2026 candidate: " + prefix)
for control_id in control_ids:
    require(control_id in module, "Missing cross-cutting fiscal control: " + control_id)

urls = re.findall(r'https://[^"\s]+', module + "\n" + module_2027)
require(len(urls) >= 8, "Expected at least eight official source URLs across the 2026/2027 packs.")
for url in urls:
    parsed = urlparse(url.rstrip(".,"))
    host = (parsed.hostname or "").lower()
    official_host = host == "gob.mx" or host.endswith(".gob.mx") or host in {"inegi.org.mx", "www.inegi.org.mx"}
    require(parsed.scheme == "https" and official_host and not parsed.port and not parsed.username and not parsed.password,
            "Non-official or non-HTTPS source URL: " + url)
require('status: "informational_candidates_only"' in module,
        "The pack must remain informational_candidates_only.")
require('sha256Verified: true' in module,
        "The 2026 pack must expose only SHA-256-verified archived sources.")
require('sourceStatus: "official_source_snapshot_archived_legal_review_pending"' in module
        and 'sourceStatus: "official_source_snapshot_archived_legal_review_pending"' in module_2027,
        "Official sources must expose archived hashes while remaining pending independent legal review.")
require('sha256Verified: true' in module_2027,
        "The 2027 pack must expose only SHA-256-verified archived sources.")
require('activationPolicy:' in module_2027 and 'third person' in module_2027,
        "The 2027 pack must preserve independent verification and third-person approval.")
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
        "Authenticated read-only fiscal 2026 rule-pack route is missing.")
require('MX_FISCAL_2027_TRANSITION_PACK' in index and '/api/v1/fiscal/mx/2027/transition-pack' in index,
        "Authenticated read-only fiscal 2027 transition-pack route is missing.")
require('getMexicoFiscal2026RulePack' in openapi and 'getMexicoFiscal2027TransitionPack' in openapi,
        "Mexico fiscal 2026/2027 OpenAPI operations are missing.")
require(openapi.count("components:") == 1,
        "Mexico fiscal OpenAPI must contain exactly one components section.")
require(openapi.count("official_source_snapshot_archived_legal_review_pending") >= 2
        and "official_reference_located_snapshot_pending" not in openapi,
        "OpenAPI source statuses must require archived snapshot hashes and pending legal review.")
require(openapi.count("snapshotSha256:") >= 2
        and openapi.count("snapshotPath:") >= 2
        and openapi.count("snapshotRetrievedAtUtc:") >= 2,
        "OpenAPI must expose SHA-256, content-addressed path and retrieval timestamp for 2026/2027 sources.")
require(openapi.count("archiveManifestPath:") >= 2 and openapi.count("const: false") == 0,
        "Both API packs must document the verified SHA-256 manifest without false verification flags.")

require('previewRfa2026Rule12' in tests and 'previewRfa2026Rule14' in tests
        and 'checkRfa2026Rule18' in tests and 'checkRfa2026Rule19' in tests,
        "One or more AGAPES arithmetic/control test suites are missing.")
for marker in ["screenLISR2027AgapesIndividual", "previewLif2027VatOption", "MX_UMA_2026"]:
    require(marker in module_2027 and marker in tests_2027,
            "Missing 2027 calculation/data test coverage: " + marker)
for rule_id in [
    "MX_LISR_2027_113E_RESICO_INDIVIDUAL_LIMIT",
    "MX_LISR_2027_113E_AGAPES_INDIVIDUAL_EXEMPTION",
    "MX_LISR_2027_78A_F_LARGE_ENTITY_DEDUCTION_LIMITS",
    "MX_LIF_2027_ART25_XVIII_RESICO_VAT_7_OPTION",
    "MX_LIF_2027_PLATFORM_CORPORATE_SELLER_ISR_WITHHOLDING",
    "MX_LISR_2027_PLAN_MEXICO_INVESTMENT_INCENTIVE",
]:
    require(rule_id in module_2027, "Missing Mexico 2027 candidate: " + rule_id)
require('2027-02-15' in module and '2026-12-18' in module and '2027-01-04' in module,
        "Required 2026/2027 fiscal calendar entries are missing.")
require('snapshot pending' in doc.lower() or 'snapshot' in doc.lower(),
        "The 2026 normative baseline document must explain source archival and hash review.")
require('snapshot' in doc_2027.lower() and 'DOF_LIF_2027' in module_2027,
        "The 2027 normative baseline and official source record must be present.")
require('3.13.32' in doc_2027 and '3.13.33' in doc_2027 and '2027' in doc_2027,
        "RESICO 2027 Buzon Tributario/e.firma transition controls are missing.")
require('$900,000' in doc_2027 and '$1,000,000' in doc_2027 and 'conflicto de versión' in doc_2027.lower(),
        "The historical RMF 2026 vs. LISR 2027 AGAPES threshold conflict must remain explicit.")

if errors:
    print("RESULT=FAIL")
    print("\n".join(errors))
    sys.exit(1)

print("RESULT=PASS_STATIC_ONLY")
print("API_SOURCE_RECORDS=8")
print("RFA_2026_CANDIDATES=16")
print("CROSS_CUTTING_CONTROLS=5")
print("MEXICO_2027_CANDIDATES=6")
print("UMA_2026=117.31_DAILY_3566.22_MONTHLY_42794.64_ANNUAL")
print("NOTE=This static check does not approve legal interpretation, verify source snapshots or certify tax calculations.")
