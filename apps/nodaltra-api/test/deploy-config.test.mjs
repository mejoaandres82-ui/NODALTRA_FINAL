import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MIGRATION_FILES } from "../../../packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs";

const script = fileURLToPath(new URL("../scripts/check-deploy-config.mjs", import.meta.url));
const baseEnv = {
  ...process.env,
  CLOUDFLARE_HYPERDRIVE_ID: "11111111-1111-4111-8111-111111111111",
  SUPABASE_URL: "https://upjnqzfwujoebzwekpiw.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key_for_preflight_only",
  APP_ORIGIN: "https://nodaltra.example.com"
};

function run(overrides = {}) {
  return spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: { ...baseEnv, ...overrides }
  });
}

test("el Worker declara un rate limiter dedicado para refresh/logout", () => {
  const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
  assert.match(config, /AUTH_SESSION_LIMITER:\s*bindings\.rateLimit\(/);
  assert.match(config, /namespace:\s*"1206101003"/);
  assert.match(config, /simple:\s*\{\s*limit:\s*60,\s*period:\s*60\s*\}/);
});
test("deploy preflight accepts the configured Supabase project and publishable key type", () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Preflight correcto/);
  assert.match(result.stdout, new RegExp(`${MIGRATION_FILES.length} migraciones versionadas \\(001–${String(MIGRATION_FILES.length).padStart(3, "0")}\\)`));
  assert.equal(result.stdout.includes(baseEnv.SUPABASE_PUBLISHABLE_KEY), false);
});

test("deploy preflight rejects a Supabase secret key in the publishable-key binding", () => {
  const result = run({ SUPABASE_PUBLISHABLE_KEY: "sb_secret_do_not_use_here" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /sb_publishable_/);
});

test("deploy preflight rejects legacy or malformed API-key values for this deployment", () => {
  const result = run({ SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOiJIUzI1NiJ9.fake.signature" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /sb_publishable_/);
});
test("deploy preflight normalizes a trailing slash on HTTPS origins", () => {
  const result = run({
    SUPABASE_URL: baseEnv.SUPABASE_URL + "/",
    APP_ORIGIN: baseEnv.APP_ORIGIN + "/"
  });
  assert.equal(result.status, 0, result.stderr);
});

import { readFileSync } from "node:fs";

test("la identidad de producción usa exclusivamente el origen workers.dev de NODALTRA", () => {
  const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
  const workflow = readFileSync(new URL("../../../.github/workflows/nodaltra-cloudflare-api.yml", import.meta.url), "utf8");
  const origin = "https://nodaltra-api.nodaltra-mx.workers.dev";
  assert.ok(config.includes(`APP_ORIGIN: bindings.text("${origin}")`));
  assert.ok(workflow.includes(`APP_ORIGIN: ${origin}`));
  assert.ok(workflow.includes(`WORKER_URL: ${origin}`));
  assert.equal(config.includes("koffein.workers.dev"), false);
  assert.equal(workflow.includes("koffein.workers.dev"), false);
});

test("staging preflight accepts only its isolated Supabase project and Worker origin", () => {
  const result = run({
    NODALTRA_DEPLOY_TARGET: "staging",
    CLOUDFLARE_STAGING_HYPERDRIVE_ID: "22222222-2222-4222-8222-222222222222",
    SUPABASE_URL: "https://xsiwxnjrfnnlujgfctsn.supabase.co",
    APP_ORIGIN: "https://nodaltra-api-staging.nodaltra-mx.workers.dev"
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Preflight correcto para staging/);
  assert.equal(result.stdout.includes("sb_publishable_test_key_for_preflight_only"), false);
});

test("staging preflight rejects the root hostname without the .com TLD", () => {
  const result = run({
    NODALTRA_DEPLOY_TARGET: "staging",
    CLOUDFLARE_STAGING_HYPERDRIVE_ID: "22222222-2222-4222-8222-222222222222",
    SUPABASE_URL: "https://xsiwxnjrfnnlujgfctsn.supabase.co",
    APP_ORIGIN: "https://nodaltra"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_ORIGIN no corresponde al Worker staging/);
});

test("staging preflight rejects the parked custom domain as APP_ORIGIN", () => {
  const result = run({
    NODALTRA_DEPLOY_TARGET: "staging",
    CLOUDFLARE_STAGING_HYPERDRIVE_ID: "22222222-2222-4222-8222-222222222222",
    SUPABASE_URL: "https://xsiwxnjrfnnlujgfctsn.supabase.co",
    APP_ORIGIN: "https://nodaltra.com"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_ORIGIN no corresponde al Worker staging/);
});

test("staging preflight rejects a production Supabase URL", () => {
  const result = run({
    NODALTRA_DEPLOY_TARGET: "staging",
    CLOUDFLARE_STAGING_HYPERDRIVE_ID: "22222222-2222-4222-8222-222222222222",
    SUPABASE_URL: "https://upjnqzfwujoebzwekpiw.supabase.co",
    APP_ORIGIN: "https://nodaltra-api-staging.nodaltra-mx.workers.dev"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no corresponde al proyecto Supabase staging/);
});

test("staging preflight rejects production Hyperdrive binding", () => {
  const result = run({
    NODALTRA_DEPLOY_TARGET: "staging",
    CLOUDFLARE_STAGING_HYPERDRIVE_ID: undefined,
    SUPABASE_URL: "https://xsiwxnjrfnnlujgfctsn.supabase.co",
    APP_ORIGIN: "https://nodaltra-api-staging.nodaltra-mx.workers.dev"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /CLOUDFLARE_STAGING_HYPERDRIVE_ID/);
});

test("staging preflight rejects the previous Koffein workers.dev origin", () => {
  const result = run({
    NODALTRA_DEPLOY_TARGET: "staging",
    CLOUDFLARE_STAGING_HYPERDRIVE_ID: "22222222-2222-4222-8222-222222222222",
    SUPABASE_URL: "https://xsiwxnjrfnnlujgfctsn.supabase.co",
    APP_ORIGIN: "https://nodaltra-api-staging.koffein.workers.dev"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_ORIGIN no corresponde al Worker staging/);
});

test("production preflight rejects the previous Koffein workers.dev origin", () => {
  const result = run({
    APP_ORIGIN: "https://nodaltra-api.koffein.workers.dev"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_ORIGIN no corresponde al Worker production/);
});
