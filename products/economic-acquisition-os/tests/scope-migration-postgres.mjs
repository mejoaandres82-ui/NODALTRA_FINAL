import assert from "node:assert/strict";
import pg from "pg";

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the migration integration test.");

const pool = new Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000
});
const client = await pool.connect();

try {
  await client.query("BEGIN");

  const organizationsConstraint = await client.query(
    "SELECT convalidated FROM pg_constraint WHERE conrelid='organizations'::regclass AND conname='organizations_active_nodaltra_segments_check'"
  );
  const campaignsConstraint = await client.query(
    "SELECT convalidated FROM pg_constraint WHERE conrelid='campaigns'::regclass AND conname='campaigns_active_nodaltra_segments_check'"
  );
  assert.equal(organizationsConstraint.rowCount, 1, "organizations must have the active-segment constraint");
  assert.equal(campaignsConstraint.rowCount, 1, "campaigns must have the active-segment constraint");

  const defaultSegments = await client.query(
    "SELECT segments FROM campaigns WHERE slug='nodaltra-ci-active-segment-default'"
  );
  assert.equal(defaultSegments.rowCount, 0);

  const newCampaign = await client.query(
    "INSERT INTO campaigns (slug,name) VALUES ('nodaltra-ci-active-segment-default','NODALTRA CI') RETURNING segments"
  );
  assert.deepEqual(newCampaign.rows[0].segments, ["producers", "buyers", "suppliers", "allies"]);

  const producer = await client.query(
    "INSERT INTO organizations (name,segment) VALUES ('NODALTRA CI Producer','producers') RETURNING id"
  );
  assert.ok(producer.rows[0].id);

  // Simulate a pre-existing deployment with legacy restaurant rows. NOT VALID
  // must retain those rows but reject every new insert/update outside Agro/B2B.
  await client.query("ALTER TABLE organizations DROP CONSTRAINT organizations_active_nodaltra_segments_check");
  const legacyOrganization = await client.query(
    "INSERT INTO organizations (name,segment) VALUES ('Legacy restaurant row','restaurants') RETURNING id"
  );
  await client.query(
    "ALTER TABLE organizations ADD CONSTRAINT organizations_active_nodaltra_segments_check " +
    "CHECK (segment IN ('producers','buyers','suppliers','allies')) NOT VALID"
  );
  const preservedOrganization = await client.query(
    "SELECT segment FROM organizations WHERE id=$1",
    [legacyOrganization.rows[0].id]
  );
  assert.equal(preservedOrganization.rows[0].segment, "restaurants");
  assert.equal(
    (await client.query(
      "SELECT convalidated FROM pg_constraint WHERE conrelid='organizations'::regclass AND conname='organizations_active_nodaltra_segments_check'"
    )).rows[0].convalidated,
    false
  );

  await client.query("SAVEPOINT reject_new_restaurant");
  await assert.rejects(
    client.query("INSERT INTO organizations (name,segment) VALUES ('New restaurant row','restaurants')"),
    error => error.code === "23514"
  );
  await client.query("ROLLBACK TO SAVEPOINT reject_new_restaurant");

  await client.query("SAVEPOINT reject_legacy_restaurant_update");
  await assert.rejects(
    client.query("UPDATE organizations SET name='Should not update legacy row' WHERE id=$1", [legacyOrganization.rows[0].id]),
    error => error.code === "23514"
  );
  await client.query("ROLLBACK TO SAVEPOINT reject_legacy_restaurant_update");

  // Repeat the same preservation/enforcement contract for campaign segments.
  await client.query("ALTER TABLE campaigns DROP CONSTRAINT campaigns_active_nodaltra_segments_check");
  const legacyCampaign = await client.query(
    "INSERT INTO campaigns (slug,name,segments) VALUES ('nodaltra-ci-legacy-segment','Legacy campaign',ARRAY['restaurants']::text[]) RETURNING id"
  );
  await client.query(
    "ALTER TABLE campaigns ADD CONSTRAINT campaigns_active_nodaltra_segments_check " +
    "CHECK (segments <@ ARRAY['producers','buyers','suppliers','allies']::text[]) NOT VALID"
  );
  const preservedCampaign = await client.query(
    "SELECT segments FROM campaigns WHERE id=$1",
    [legacyCampaign.rows[0].id]
  );
  assert.deepEqual(preservedCampaign.rows[0].segments, ["restaurants"]);

  await client.query("SAVEPOINT reject_new_restaurant_campaign");
  await assert.rejects(
    client.query(
      "INSERT INTO campaigns (slug,name,segments) VALUES ('nodaltra-ci-new-restaurant-campaign','New legacy scope',ARRAY['restaurants']::text[])"
    ),
    error => error.code === "23514"
  );
  await client.query("ROLLBACK TO SAVEPOINT reject_new_restaurant_campaign");

  process.stdout.write("NODALTRA active acquisition segment migration: PASS (legacy rows preserved, new restaurant data rejected).\\n");
} finally {
  try { await client.query("ROLLBACK"); } catch {}
  client.release();
  await pool.end();
}
