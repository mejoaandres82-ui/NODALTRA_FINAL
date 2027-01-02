import { pathToFileURL } from "node:url";

export const STAGING_PROJECT_REF = "xsiwxnjrfnnlujgfctsn";

export function validateStagingDatabaseTarget(raw) {
  if (typeof raw !== "string" || raw.length === 0) {
    throw new TypeError("NODALTRA_AGRO_INGEST_DATABASE_URL is required.");
  }

  let uri;
  try {
    uri = new URL(raw);
  } catch {
    throw new TypeError("The ingestion database URL is malformed.");
  }

  if (!["postgres:", "postgresql:"].includes(uri.protocol)) {
    throw new TypeError("The ingestion database URL must use PostgreSQL.");
  }

  const username = decodeURIComponent(uri.username);
  const database = uri.pathname.replace(/^\//, "");
  const port = uri.port || "5432";
  const poolerHost = uri.hostname.endsWith(".pooler.supabase.com");
  const directHost = uri.hostname === "db." + STAGING_PROJECT_REF + ".supabase.co";
  const stagingPooler = poolerHost && username === "postgres." + STAGING_PROJECT_REF;
  const stagingDirect = directHost && username === "postgres";

  if (!stagingPooler && !stagingDirect) {
    throw new TypeError("The ingestion database target is not the authorized NODALTRA staging project.");
  }
  if (database !== "postgres" || port !== "5432" || !uri.password) {
    throw new TypeError("The staging ingestion connection must target database postgres on port 5432 with a password.");
  }

  return Object.freeze({
    projectRef: STAGING_PROJECT_REF,
    hostname: uri.hostname,
    database,
    port
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = validateStagingDatabaseTarget(process.env.NODALTRA_AGRO_INGEST_DATABASE_URL);
  process.stdout.write(
    "Verified staging-only PostgreSQL target: " + target.projectRef + " (" + target.hostname + ").\n"
  );
}
