#!/usr/bin/env python3
"""Static integrity validator for the NODALTRA Trust & Integrity addendum."""
from pathlib import Path
import csv, json, yaml, sys
ROOT = Path(__file__).resolve().parents[1]
errors=[]
required_files = [
 'README.md','docs/01_SECURITY_PRIVACY_ARCHITECTURE.md','docs/02_FINANCIAL_CORRECTNESS_ASSURANCE.md',
 'docs/03_THREAT_MODEL_AND_TRUST_BOUNDARIES.md','docs/04_CUSTOMER_TRUST_AND_CONTRACTS.md',
 'docs/05_INCIDENT_RESPONSE_BACKUP_AND_RECOVERY.md','docs/06_RELEASE_GATES_AND_EVIDENCE.md',
 'docs/07_INTEGRATION_WITH_BLUEPRINT_V4.md','catalogs/security_control_catalog.csv',
 'catalogs/threat_model.csv','catalogs/financial_invariants.csv','catalogs/verification_test_catalog.csv',
 'catalogs/data_classification_and_retention.csv','catalogs/proposed_assurance_schema.csv',
 'contracts/security-event.schema.json','contracts/correctness-evidence.schema.json',
 'contracts/assurance-claim.schema.json','contracts/human-approval.schema.json',
 'config/security-baseline.yaml','config/automation-risk-policy.yaml','tests/acceptance_assertions.yaml',
 'research/source_register.csv']
for rel in required_files:
    if not (ROOT/rel).exists(): errors.append(f'MISSING {rel}')
def readcsv(rel):
    with open(ROOT/rel,encoding='utf-8-sig',newline='') as f: return list(csv.DictReader(f))
for rel, key in [('catalogs/security_control_catalog.csv','control_id'),('catalogs/threat_model.csv','threat_id'),('catalogs/financial_invariants.csv','invariant_id'),('catalogs/verification_test_catalog.csv','test_id')]:
    rows=readcsv(rel)
    vals=[r[key] for r in rows]
    if len(vals)!=len(set(vals)): errors.append(f'DUPLICATE {key} in {rel}')
    if not rows: errors.append(f'EMPTY {rel}')
for rel in ['contracts/security-event.schema.json','contracts/correctness-evidence.schema.json','contracts/assurance-claim.schema.json','contracts/human-approval.schema.json']:
    try: json.loads((ROOT/rel).read_text())
    except Exception as e: errors.append(f'INVALID JSON {rel}: {e}')
for rel in ['config/security-baseline.yaml','config/automation-risk-policy.yaml','tests/acceptance_assertions.yaml']:
    try: yaml.safe_load((ROOT/rel).read_text())
    except Exception as e: errors.append(f'INVALID YAML {rel}: {e}')
# Cross-catalog coverage: every critical invariant must have at least one financial test.
invs=readcsv('catalogs/financial_invariants.csv')
tests=readcsv('catalogs/verification_test_catalog.csv')
if not any(t['domain']=='Financial Correctness' for t in tests): errors.append('NO_FINANCIAL_TESTS')
if not any(t['domain']=='Security' for t in tests): errors.append('NO_SECURITY_TESTS')
if any(r.get('severity')=='Critical' for r in invs) and not any(t['domain']=='Financial Correctness' for t in tests): errors.append('CRITICAL_INVARIANTS_UNTESTED')
print(f"SECURITY_CONTROLS={len(readcsv('catalogs/security_control_catalog.csv'))}")
print(f"THREATS={len(readcsv('catalogs/threat_model.csv'))}")
print(f"FINANCIAL_INVARIANTS={len(invs)}")
print(f"VERIFICATION_TESTS={len(tests)}")
print(f"PROPOSED_ASSURANCE_TABLES={len(readcsv('catalogs/proposed_assurance_schema.csv'))}")
if errors:
    print('RESULT=FAIL')
    for e in errors: print('ERROR:',e)
    sys.exit(1)
print('RESULT=PASS_STATIC_ONLY')
print('NOTE=No runtime database, security, accounting, restore, or E2E tests are executed by this script.')
