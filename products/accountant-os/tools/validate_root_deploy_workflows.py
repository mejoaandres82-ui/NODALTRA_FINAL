#!/usr/bin/env python3
"""Static guardrails for the active root-level Accountant deployment workflows."""
from pathlib import Path
import sys
import yaml

PRODUCT_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = PRODUCT_ROOT.parents[1]
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
errors = []


def fail(message: str) -> None:
    errors.append(message)


def read_workflow(name: str):
    path = WORKFLOWS / name
    if not path.is_file():
        fail(f"Missing active root workflow: {path.relative_to(REPO_ROOT)}")
        return {}
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except Exception as exc:
        fail(f"Invalid YAML in {path.relative_to(REPO_ROOT)}: {exc}")
        return {}
    return data


def trigger_config(workflow):
    # PyYAML YAML 1.1 treats an unquoted workflow trigger key as boolean True.
    return workflow.get("on", workflow.get(True, {})) or {}


api = read_workflow("deploy-accounting-api.yml")
staging = read_workflow("deploy-accounting-staging.yml")
portal = read_workflow("deploy-accounting-portal.yml")

for name, workflow, confirmation, environment in (
    ("deploy-accounting-api.yml", api, "confirm_production", "production"),
    ("deploy-accounting-staging.yml", staging, "confirm_staging", "staging"),
    ("deploy-accounting-portal.yml", portal, "confirm_production", "production"),
):
    triggers = trigger_config(workflow)
    dispatch = triggers.get("workflow_dispatch")
    if not isinstance(dispatch, dict):
        fail(f"{name} must use workflow_dispatch only")
        continue
    inputs = dispatch.get("inputs", {})
    gate = inputs.get(confirmation, {})
    if gate.get("required") is not True or gate.get("type") != "boolean" or gate.get("default") is not False:
        fail(f"{name} must require an explicit false-by-default boolean {confirmation}")
    deploy = (workflow.get("jobs") or {}).get("deploy") or {}
    if deploy.get("environment") != environment:
        fail(f"{name} must target the protected {environment} GitHub Environment")
    if confirmation not in str(deploy.get("if", "")):
        fail(f"{name} deploy job is not conditional on {confirmation}")
    if workflow.get("permissions", {}).get("contents") != "read":
        fail(f"{name} must use contents: read")

api_defaults = ((api.get("jobs") or {}).get("deploy") or {}).get("defaults", {}).get("run", {})
staging_defaults = ((staging.get("jobs") or {}).get("deploy") or {}).get("defaults", {}).get("run", {})
if api_defaults.get("working-directory") != "products/accountant-os/apps/api":
    fail("Production API workflow has an incorrect API working directory")
if staging_defaults.get("working-directory") != "products/accountant-os/apps/api":
    fail("Staging workflow has an incorrect API working directory")

portal_steps = ((portal.get("jobs") or {}).get("deploy") or {}).get("steps") or []
staging_steps = ((staging.get("jobs") or {}).get("deploy") or {}).get("steps") or []
portal_directories = [s.get("working-directory") for s in portal_steps if s.get("working-directory")]
if portal_directories.count("products/accountant-os/apps/portal") < 3:
    fail("Production portal workflow must build, dry-run and deploy from the product portal directory")
if any(s.get("working-directory") == "apps/portal" for s in staging_steps):
    fail("Staging workflow contains an incorrect relative portal working directory")

required_files = (
    "products/accountant-os/apps/api/wrangler.toml",
    "products/accountant-os/apps/api/wrangler.staging.toml",
    "products/accountant-os/apps/portal/wrangler.toml",
    "products/accountant-os/apps/portal/wrangler.staging.toml",
    "products/accountant-os/apps/portal/public/_headers",
    "products/accountant-os/apps/portal/scripts/render-static-security-headers.mjs",
)
for relative in required_files:
    if not (REPO_ROOT / relative).is_file():
        fail(f"Missing deployment/runtime file: {relative}")

for name, workflow in (("deploy-accounting-api.yml", api), ("deploy-accounting-staging.yml", staging)):
    deploy = (workflow.get("jobs") or {}).get("deploy") or {}
    step_text = "\n".join(str(step.get("run", "")) for step in deploy.get("steps", []))
    for required in ("scripts/deploy-preflight.mjs", "scripts/apply-migrations.sh", "v4-source-reconciliation.sql"):
        if required not in step_text:
            fail(f"{name} is missing required gate: {required}")

portal_job_text = "\n".join(
    str(step.get("run", "")) for step in ((portal.get("jobs") or {}).get("deploy") or {}).get("steps", [])
)
for required in ("wrangler.toml", "render-static-security-headers.mjs", "npm run typecheck", "npm run build", "/auth/callback"):
    if required not in portal_job_text:
        fail(f"deploy-accounting-portal.yml is missing required gate: {required}")

print("ROOT_DEPLOY_WORKFLOWS=3")
print("MANUAL_CONFIRMATION_GATES=3")
print("PROTECTED_ENVIRONMENTS=staging,production")
print("PORTAL_SECURITY_HEADERS=REQUIRED")
if errors:
    print("RESULT=FAIL")
    for item in errors:
        print("ERROR=" + item)
    sys.exit(1)
print("RESULT=PASS")
