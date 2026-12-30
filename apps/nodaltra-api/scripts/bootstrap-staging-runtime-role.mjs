import { Pool } from "pg";

const PROJECT_REF = "xsiwxnjrfnnlujgfctsn";
const RUNTIME_ROLE = "nodaltra_staging_runtime";
const APP_ROLE = "nodaltra_app";
const rawUrl = process.env.NODALTRA_MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
const runtimePassword = process.env.NODALTRA_STAGING_RUNTIME_PASSWORD;

function validateAdminUri(raw) {
  if (!raw) throw new Error("Falta SUPABASE_STAGING_MIGRATION_DATABASE_URL.");
  let uri;
  try { uri = new URL(raw); } catch { throw new Error("La URI administrativa de staging no es válida."); }
  const host = uri.hostname.toLowerCase();
  const pooler = host.endsWith(".pooler.supabase.com");
  const validHost = host === "db." + PROJECT_REF + ".supabase.co" || pooler;
  const validUser = pooler
    ? decodeURIComponent(uri.username) === "postgres." + PROJECT_REF
    : decodeURIComponent(uri.username) === "postgres";
  const placeholders = ["YOUR-PASSWORD", "PROJECT_REF", "[", "]"];
  if (!["postgres:", "postgresql:"].includes(uri.protocol) ||
      !validHost || !validUser || uri.port !== "5432" ||
      uri.pathname !== "/postgres" || !uri.password ||
      placeholders.some(token => raw.includes(token)) ||
      !["require", "verify-ca", "verify-full"].includes((uri.searchParams.get("sslmode") || "").toLowerCase())) {
    throw new Error("La URI debe apuntar a nodaltra-staging mediante TLS y puerto 5432. El valor nunca se imprime.");
  }
  return uri;
}

if (typeof runtimePassword !== "string" || runtimePassword.length < 48) {
  throw new Error("La contraseña temporal del rol runtime no cumple la longitud mínima.");
}

const uri = validateAdminUri(rawUrl);
const pool = new Pool({
  connectionString: uri.toString(),
  max: 1,
  connectionTimeoutMillis: 15000,
  application_name: "nodaltra-staging-role-bootstrap"
});
const client = await pool.connect();

try {
  await client.query("BEGIN");
  const admin = await client.query("SELECT current_user AS role");
  if (admin.rows[0]?.role !== "postgres") {
    throw new Error("La conexión administrativa no inició como postgres; se rechaza el bootstrap.");
  }

  const appRole = await client.query(
    "SELECT rolcanlogin, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1",
    [APP_ROLE]
  );
  if (!appRole.rowCount || appRole.rows[0].rolcanlogin || appRole.rows[0].rolsuper || appRole.rows[0].rolbypassrls) {
    throw new Error("nodaltra_app debe conservar NOLOGIN, NOSUPERUSER y NOBYPASSRLS.");
  }

  const existing = await client.query(
    "SELECT rolcanlogin, rolinherit, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication " +
    "FROM pg_roles WHERE rolname = $1",
    [RUNTIME_ROLE]
  );

  if (existing.rowCount) {
    const role = existing.rows[0];
    if (!role.rolcanlogin || !role.rolinherit || role.rolsuper || role.rolbypassrls ||
        role.rolcreatedb || role.rolcreaterole || role.rolreplication) {
      throw new Error("El rol runtime existente no cumple el perfil restringido; no se eliminará.");
    }

    const memberships = await client.query(
      "SELECT parent.rolname AS parent_role, grantor.rolname AS grantor " +
      "FROM pg_auth_members m " +
      "JOIN pg_roles parent ON parent.oid = m.roleid " +
      "JOIN pg_roles member ON member.oid = m.member " +
      "JOIN pg_roles grantor ON grantor.oid = m.grantor " +
      "WHERE member.rolname = $1",
      [RUNTIME_ROLE]
    );
    if (memberships.rowCount !== 1 ||
        memberships.rows[0].parent_role !== APP_ROLE ||
        memberships.rows[0].grantor !== "postgres") {
      throw new Error("El rol runtime tiene membresías inesperadas; se requiere revisión y no se eliminará.");
    }

    const ownership = await client.query(
      "SELECT count(*)::integer AS owned_objects FROM pg_shdepend " +
      "WHERE refclassid = 'pg_authid'::regclass AND refobjid = $1::text::regrole AND deptype = 'o'",
      [RUNTIME_ROLE]
    );
    if (ownership.rows[0]?.owned_objects !== 0) {
      throw new Error("El rol runtime posee objetos; no se eliminará.");
    }

    const sessions = await client.query(
      "SELECT count(*)::integer AS active_sessions FROM pg_stat_activity " +
      "WHERE usename = $1 AND pid <> pg_backend_pid()",
      [RUNTIME_ROLE]
    );
    if (sessions.rows[0]?.active_sessions !== 0) {
      throw new Error("El rol runtime tiene sesiones activas; no se eliminará.");
    }

    // Supabase-managed Postgres may reject ALTER ROLE password rotation.
    // This login is staging-only and is not yet referenced by Hyperdrive.
    // Remove only our own nodaltra_app membership, then recreate the role
    // with a one-run password. Any failure rolls the entire transaction back.
    await client.query("REVOKE nodaltra_app FROM nodaltra_staging_runtime");
    await client.query("DROP ROLE nodaltra_staging_runtime");
  }

  const ddl = await client.query(
    "SELECT format('CREATE ROLE %I WITH LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', $1::text, $2::text) AS sql",
    [RUNTIME_ROLE, runtimePassword]
  );
  await client.query(ddl.rows[0].sql);
  await client.query("GRANT nodaltra_app TO nodaltra_staging_runtime WITH INHERIT TRUE, SET TRUE");

  const verified = await client.query(
    "SELECT r.rolcanlogin, r.rolinherit, r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole, " +
    "m.inherit_option, m.set_option, " +
    "EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
    "WHERE n.nspname = 'public' AND left(c.relname, 9) = 'nodaltra_' AND c.relowner = r.oid) AS owns_protected_objects " +
    "FROM pg_roles r JOIN pg_auth_members m ON m.member = r.oid " +
    "JOIN pg_roles parent ON parent.oid = m.roleid " +
    "WHERE r.rolname = $1 AND parent.rolname = $2",
    [RUNTIME_ROLE, APP_ROLE]
  );
  const role = verified.rows[0];
  if (!role || !role.rolcanlogin || !role.rolinherit || role.rolsuper || role.rolbypassrls ||
      role.rolcreatedb || role.rolcreaterole || !role.inherit_option || !role.set_option ||
      role.owns_protected_objects) {
    throw new Error("El rol runtime no cumple el contrato mínimo de privilegios o pertenencia a nodaltra_app.");
  }
  await client.query("COMMIT");
  process.stdout.write(JSON.stringify({
    ok: true,
    role: RUNTIME_ROLE,
    memberOf: APP_ROLE,
    login: role.rolcanlogin,
    inherit: role.inherit_option,
    setRole: role.set_option,
    bypassRls: role.rolbypassrls,
    ownsProtectedObjects: role.owns_protected_objects,
    passwordLogged: false
  }) + "\n");
} catch (error) {
  try { await client.query("ROLLBACK"); } catch {}
  process.stderr.write(JSON.stringify({
    ok: false,
    code: error.code || "STAGING_ROLE_BOOTSTRAP_FAILED",
    message: error.message,
    passwordLogged: false
  }) + "\n");
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
