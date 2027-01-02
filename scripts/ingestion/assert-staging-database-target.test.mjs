import test from "node:test";
import assert from "node:assert/strict";
import {
  STAGING_PROJECT_REF,
  validateStagingDatabaseTarget
} from "./assert-staging-database-target.mjs";

const password = "test-password";

test("accepts the dedicated staging Session Pooler identity", () => {
  const target = validateStagingDatabaseTarget(
    "postgresql://postgres." + STAGING_PROJECT_REF + ":" + password +
    "@aws-0-ca-central-1.pooler.supabase.com:5432/postgres"
  );
  assert.equal(target.projectRef, STAGING_PROJECT_REF);
  assert.equal(target.database, "postgres");
  assert.equal(target.port, "5432");
});

test("accepts a direct staging database URL with the staging project host", () => {
  const target = validateStagingDatabaseTarget(
    "postgresql://postgres:" + password +
    "@db." + STAGING_PROJECT_REF + ".supabase.co:5432/postgres"
  );
  assert.equal(target.hostname, "db." + STAGING_PROJECT_REF + ".supabase.co");
});

test("rejects a production project even when it uses a Supabase pooler", () => {
  assert.throws(() => validateStagingDatabaseTarget(
    "postgresql://postgres.upjnqzfwujoebzwekpiw:" + password +
    "@aws-0-ca-central-1.pooler.supabase.com:5432/postgres"
  ), /not the authorized NODALTRA staging project/);
});

test("rejects a staging project ref on an untrusted database host", () => {
  assert.throws(() => validateStagingDatabaseTarget(
    "postgresql://postgres." + STAGING_PROJECT_REF + ":" + password +
    "@attacker.example:5432/postgres"
  ), /not the authorized NODALTRA staging project/);
});

test("rejects wrong database and nonstandard port", () => {
  assert.throws(() => validateStagingDatabaseTarget(
    "postgresql://postgres." + STAGING_PROJECT_REF + ":" + password +
    "@aws-0-ca-central-1.pooler.supabase.com:5432/other"
  ), /must target database postgres/);
  assert.throws(() => validateStagingDatabaseTarget(
    "postgresql://postgres." + STAGING_PROJECT_REF + ":" + password +
    "@aws-0-ca-central-1.pooler.supabase.com:6543/postgres"
  ), /must target database postgres/);
});

test("rejects missing and malformed secrets without echoing them", () => {
  assert.throws(() => validateStagingDatabaseTarget(""), /is required/);
  assert.throws(() => validateStagingDatabaseTarget("not-a-url"), /malformed/);
});
