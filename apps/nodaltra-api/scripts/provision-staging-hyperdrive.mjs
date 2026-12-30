import { appendFileSync } from "node:fs";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const runtimePassword = process.env.NODALTRA_STAGING_RUNTIME_PASSWORD;
const caCertificateId = process.env.CLOUDFLARE_HYPERDRIVE_CA_CERTIFICATE_ID;
const expectedName = "nodaltra-postgres-staging";
const expectedHost = "db.xsiwxnjrfnnlujgfctsn.supabase.co";
const expectedUser = "nodaltra_staging_runtime";
const expectedDatabase = "postgres";

if (!accountId || !apiToken || !runtimePassword || !caCertificateId) {
  throw new Error("Faltan credenciales o metadatos para crear Hyperdrive de staging.");
}

async function request(method, path, body) {
  const response = await fetch("https://api.cloudflare.com/client/v4" + path, {
    method,
    headers: {
      Authorization: "Bearer " + apiToken,
      "Content-Type": "application/json"
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    const errors = Array.isArray(payload?.errors) ? payload.errors : [];
    const codes = errors.map(item => item.code).join(",") || "unknown";
    const details = errors.map(item => String(item.message || "").replace(/[\\r\\n\\t]/g, " ").slice(0, 240)).filter(Boolean).join(" | ").slice(0, 600) || "Cloudflare no devolvió un detalle legible.";
    throw new Error("Cloudflare Hyperdrive API rechazó " + method + " (" + response.status + ", codes: " + codes + "). Detalle: " + details);
  }
  return payload.result;
}

const basePath = "/accounts/" + accountId + "/hyperdrive/configs";
const list = await request("GET", basePath + "?page=1&per_page=100");
const matches = (Array.isArray(list) ? list : []).filter(item => item.name === expectedName);
if (matches.length > 1) throw new Error("Hay más de una configuración Hyperdrive con el nombre de staging; se requiere reconciliación manual.");

const payload = {
  name: expectedName,
  origin: {
    scheme: "postgres",
    host: expectedHost,
    port: 5432,
    database: expectedDatabase,
    user: expectedUser,
    password: runtimePassword
  },
  origin_connection_limit: 5,
  caching: { disabled: true },
  mtls: {
    ca_certificate_id: caCertificateId,
    sslmode: "verify-full"
  }
};

let result;
if (matches.length === 1) {
  const existing = matches[0];
  if (existing.origin?.host !== expectedHost ||
      existing.origin?.database !== expectedDatabase ||
      existing.origin?.user !== expectedUser ||
      existing.name !== expectedName) {
    throw new Error("La configuración existente no apunta exactamente al origen staging esperado; no se sobrescribió.");
  }
  result = await request("PATCH", basePath + "/" + existing.id, payload);
} else {
  result = await request("POST", basePath, payload);
}

if (!result?.id || result.name !== expectedName) throw new Error("Cloudflare no devolvió el ID de Hyperdrive staging.");
if (!process.env.GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT no está disponible.");
appendFileSync(process.env.GITHUB_OUTPUT, "hyperdrive_id=" + result.id + "\n", { encoding: "utf8" });
process.stdout.write(JSON.stringify({
  ok: true,
  name: result.name,
  id: result.id,
  originHost: expectedHost,
  originDatabase: expectedDatabase,
  originUser: expectedUser,
  tls: "verify-full",
  cachingDisabled: true,
  passwordLogged: false
}) + "\n");
