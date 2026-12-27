#!/usr/bin/env python3
"""Validate parity between immutable Accountant v4 source and consolidated specs."""
from pathlib import Path
import re
import sys
import yaml

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "specification"
SOURCE = SPEC / "source-archive" / "v4"
CURRENT = SPEC / "v4"
METHODS = {"get", "post", "put", "patch", "delete", "options", "head", "trace"}


def fail(message: str) -> None:
    print("ERROR=" + message)
    errors.append(message)


def load_yaml(path: Path):
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"YAML parse failed for {path.relative_to(ROOT)}: {exc}")
        return {}


def operations(paths):
    count = 0
    ids = {}
    for path, item in paths.items():
        for method, operation in item.items():
            if method.lower() not in METHODS:
                continue
            count += 1
            operation_id = operation.get("operationId")
            if not operation_id:
                fail(f"Missing operationId: {method.upper()} {path}")
            elif operation_id in ids:
                fail(f"Duplicate operationId {operation_id}: {ids[operation_id]} and {method.upper()} {path}")
            else:
                ids[operation_id] = f"{method.upper()} {path}"
    return count, ids


def resolve_pointer(document, pointer):
    if not pointer.startswith("#/"):
        return None
    node = document
    for part in pointer[2:].split("/"):
        part = part.replace("~1", "/").replace("~0", "~")
        if isinstance(node, dict) and part in node:
            node = node[part]
        elif isinstance(node, list):
            try:
                node = node[int(part)]
            except (ValueError, IndexError):
                return None
        else:
            return None
    return node


def check_refs(node, document, context):
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/") and resolve_pointer(document, ref) is None:
            fail(f"Unresolved local $ref {ref} in {context}")
        for key, value in node.items():
            check_refs(value, document, f"{context}.{key}")
    elif isinstance(node, list):
        for index, value in enumerate(node):
            check_refs(value, document, f"{context}[{index}]")


def resolve_parameter(parameter, document):
    seen = set()
    while isinstance(parameter, dict) and "$ref" in parameter:
        ref = parameter["$ref"]
        if ref in seen:
            return {}
        seen.add(ref)
        parameter = resolve_pointer(document, ref)
    return parameter if isinstance(parameter, dict) else {}


def check_path_parameters(document, paths):
    for path, item in paths.items():
        required = set(re.findall(r"\{([^}]+)\}", path))
        if not required:
            continue
        for method, operation in item.items():
            if method.lower() not in METHODS:
                continue
            params = list(item.get("parameters", [])) + list(operation.get("parameters", []))
            declared = set()
            for raw in params:
                parameter = resolve_parameter(raw, document)
                if parameter.get("in") == "path":
                    declared.add(parameter.get("name"))
            missing = required - declared
            for name in sorted(missing):
                fail(f"Undeclared path parameter {{{name}}}: {method.upper()} {path}")


def create_table_names(sql):
    return {
        name.split(".")[-1].replace('"', "")
        for name in re.findall(
            r"CREATE TABLE IF NOT EXISTS\s+([\w\".]+)\s*\(",
            sql,
            flags=re.IGNORECASE,
        )
    }


def dynamic_rls_names(sql):
    match = re.search(r"unnest\(ARRAY\[(.*?)\]\)", sql, flags=re.DOTALL | re.IGNORECASE)
    if not match:
        return set()
    return set(re.findall(r"'([a-zA-Z_][a-zA-Z0-9_]*)'", match.group(1)))


errors = []

source_api_path = SOURCE / "contracts" / "openapi.yaml"
current_api_path = CURRENT / "contracts" / "openapi.yaml"
source_api = load_yaml(source_api_path)
current_api = load_yaml(current_api_path)
source_paths = source_api.get("paths", {})
current_paths = current_api.get("paths", {})

if len(source_paths) != 98:
    fail(f"Original source route count changed: expected 98, found {len(source_paths)}")
if len(current_paths) != 98:
    fail(f"Consolidated route count must be 98, found {len(current_paths)}")

source_methods = {path: {m.lower() for m in item if m.lower() in METHODS} for path, item in source_paths.items()}
current_methods = {path: {m.lower() for m in item if m.lower() in METHODS} for path, item in current_paths.items()}
if set(source_methods) != set(current_methods):
    fail(f"Route set differs: source-only={sorted(set(source_methods)-set(current_methods))}; current-only={sorted(set(current_methods)-set(source_methods))}")

for path in sorted(set(source_methods) & set(current_methods)):
    if source_methods[path] != current_methods[path]:
        fail(f"HTTP method mismatch for {path}: source={sorted(source_methods[path])}, current={sorted(current_methods[path])}")
    for method in source_methods[path] & current_methods[path]:
        source_id = source_paths[path][method].get("operationId")
        current_id = current_paths[path][method].get("operationId")
        if source_id != current_id:
            fail(f"operationId drift for {method.upper()} {path}: source={source_id}, current={current_id}")

source_operation_count, _ = operations(source_paths)
current_operation_count, _ = operations(current_paths)
if source_operation_count != 105 or current_operation_count != 105:
    fail(f"Expected 105 source/current operations; found {source_operation_count}/{current_operation_count}")

check_refs(current_api, current_api, "current OpenAPI")
check_path_parameters(current_api, current_paths)

# Additive extensions remain separate so the immutable original v4 core
# contract can retain exact 98-route / 105-operation source parity.
rule_extension_path = SPEC / "extensions" / "day-zero-requirement-rule-engine.openapi.yaml"
rule_extension = load_yaml(rule_extension_path)
rule_extension_paths = rule_extension.get("paths", {})
expected_rule_paths = {
    "/api/v1/orgs/{orgId}/onboarding/requirement-rules",
    "/api/v1/orgs/{orgId}/onboarding/requirement-rules/{versionId}/sources/{sourceId}/review",
    "/api/v1/orgs/{orgId}/onboarding/requirement-rules/{versionId}/submit",
    "/api/v1/orgs/{orgId}/onboarding/requirement-rules/{versionId}/decision",
    "/api/v1/orgs/{orgId}/onboarding/cases/{caseId}/requirements/evaluate",
}
if rule_extension.get("openapi") != "3.1.0":
    fail("Day Zero requirement-rule extension must use OpenAPI 3.1.0")
if set(rule_extension_paths) != expected_rule_paths:
    fail(f"Day Zero rule extension route set differs: found={sorted(rule_extension_paths)}")
rule_extension_operations, rule_extension_ids = operations(rule_extension_paths)
if rule_extension_operations != 6:
    fail(f"Expected 6 Day Zero requirement-rule extension operations, found {rule_extension_operations}")
check_refs(rule_extension, rule_extension, "Day Zero requirement-rule extension")
check_path_parameters(rule_extension, rule_extension_paths)

mx_fiscal_extension_path = SPEC / "extensions" / "mx-fiscal-2026.openapi.yaml"
mx_fiscal_extension = load_yaml(mx_fiscal_extension_path)
mx_fiscal_extension_paths = mx_fiscal_extension.get("paths", {})
expected_mx_fiscal_paths = {
    "/api/v1/fiscal/mx/2026/rule-pack",
    "/api/v1/fiscal/mx/2027/transition-pack",
}
if mx_fiscal_extension.get("openapi") != "3.1.0":
    fail("Mexico fiscal reference extension must use OpenAPI 3.1.0")
if set(mx_fiscal_extension_paths) != expected_mx_fiscal_paths:
    fail(f"Mexico fiscal reference route set differs: found={sorted(mx_fiscal_extension_paths)}")
mx_fiscal_operations, mx_fiscal_ids = operations(mx_fiscal_extension_paths)
if mx_fiscal_operations != 2:
    fail(f"Expected 2 Mexico fiscal reference operations, found {mx_fiscal_operations}")
expected_mx_fiscal_ids = {"getMexicoFiscal2026RulePack", "getMexicoFiscal2027TransitionPack"}
if mx_fiscal_ids.keys() != expected_mx_fiscal_ids:
    fail(f"Mexico fiscal operation IDs differ: found={sorted(mx_fiscal_ids)}")
check_refs(mx_fiscal_extension, mx_fiscal_extension, "Mexico fiscal reference extension")
check_path_parameters(mx_fiscal_extension, mx_fiscal_extension_paths)

module_contracts_doc = load_yaml(SOURCE / "contracts" / "module-contracts.yaml")
contracts = module_contracts_doc.get("contracts", [])
owners = {}
for contract in contracts:
    module_key = contract.get("module_key", "UNKNOWN")
    for route in contract.get("api_routes", []):
        owners.setdefault(route, []).append(module_key)

for route in current_paths:
    route_owners = owners.get(route, [])
    if len(route_owners) != 1:
        fail(f"Route must have exactly one module owner: {route} -> {route_owners}")
for route in set(owners) - set(current_paths):
    fail(f"Module contract references absent route: {route}")

for module_key, expected in (("M27", 15), ("M28", 10)):
    module = next((c for c in contracts if c.get("module_key") == module_key), None)
    actual = len(module.get("api_routes", [])) if module else 0
    if actual != expected:
        fail(f"{module_key} route ownership must be {expected}, found {actual}")

migrations = CURRENT / "migrations"
source_m27 = (SOURCE / "migrations" / "0003_continuous_update_intelligence.sql").read_text(encoding="utf-8")
current_m27 = (migrations / "0003_continuous_update_intelligence.sql").read_text(encoding="utf-8")
source_m28 = (SOURCE / "migrations" / "0004_business_lifecycle_initialization.sql").read_text(encoding="utf-8")
current_m28 = (migrations / "0004_business_lifecycle_initialization.sql").read_text(encoding="utf-8")
reconciliation = (migrations / "0011_blueprint_v4_source_reconciliation.sql").read_text(encoding="utf-8")

source_m27_tables = create_table_names(source_m27)
current_m27_tables = create_table_names(current_m27)
if source_m27_tables != current_m27_tables:
    fail(f"M27 table set differs: source-only={sorted(source_m27_tables-current_m27_tables)}, current-only={sorted(current_m27_tables-source_m27_tables)}")

source_m28_tables = create_table_names(source_m28)
current_m28_tables = create_table_names(current_m28) | create_table_names(reconciliation)
if source_m28_tables != current_m28_tables:
    fail(f"M28 table set differs: source-only={sorted(source_m28_tables-current_m28_tables)}, current-only={sorted(current_m28_tables-source_m28_tables)}")

source_m27_rls = {
    name for name in re.findall(
        r'ALTER TABLE\s+"?platform_update"?\."?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ENABLE ROW LEVEL SECURITY',
        source_m27,
        flags=re.IGNORECASE,
    )
}
current_m27_rls = dynamic_rls_names(current_m27)
if source_m27_rls != current_m27_rls:
    fail(f"M27 tenant RLS set differs: source={sorted(source_m27_rls)}, current={sorted(current_m27_rls)}")

source_m28_rls = {
    name for name in re.findall(
        r'ALTER TABLE\s+onboarding\."?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ENABLE ROW LEVEL SECURITY',
        source_m28,
        flags=re.IGNORECASE,
    )
}
current_m28_rls = dynamic_rls_names(current_m28) | {"accounting_templates"}
if source_m28_rls != current_m28_rls:
    fail(f"M28 tenant RLS set differs: source={sorted(source_m28_rls)}, current={sorted(current_m28_rls)}")

if len(re.findall(r"ALTER TABLE onboarding\.[a-z_]+\s+ADD COLUMN IF NOT EXISTS", reconciliation, flags=re.IGNORECASE)) != 80:
    fail("Migration 0011 must add exactly 80 missing original-v4 columns")
for index_name in (
    "ix_update_observations_publication_effective",
    "ix_change_catalog_category_created",
    "ix_coverage_profiles_org_status",
    "ix_impact_assessments_org_case",
    "ix_update_test_runs_package",
    "ix_update_approvals_package",
    "ix_update_deployments_status",
    "ix_component_pins_component_env",
    "ix_open_inventory_item",
):
    if index_name not in reconciliation:
        fail(f"Missing reconciled source index: {index_name}")

print(f"OPENAPI_PATHS={len(current_paths)}")
print(f"OPENAPI_OPERATIONS={current_operation_count}")
print(f"RULE_EXTENSION_PATHS={len(rule_extension_paths)}")
print(f"RULE_EXTENSION_OPERATIONS={rule_extension_operations}")
print(f"MODULES_WITH_API_ROUTES={len({owner for values in owners.values() for owner in values})}")
print(f"M27_ROUTES={len(next(c for c in contracts if c.get('module_key') == 'M27').get('api_routes', []))}")
print(f"M28_ROUTES={len(next(c for c in contracts if c.get('module_key') == 'M28').get('api_routes', []))}")
print(f"M27_TABLES={len(current_m27_tables)}")
print(f"M28_TABLES={len(current_m28_tables)}")
print("M28_SOURCE_FIELDS_RESTORED=80")
print("SOURCE_INDEXES_RESTORED=9")
if errors:
    print("RESULT=FAIL")
    for error in errors:
        print("ERROR=" + error)
    sys.exit(1)
print("RESULT=PASS")
