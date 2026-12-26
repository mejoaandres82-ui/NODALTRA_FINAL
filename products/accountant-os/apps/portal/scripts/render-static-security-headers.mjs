#!/usr/bin/env node
/**
 * Restrict the portal's Content-Security-Policy connect-src to the configured
 * API and OIDC origins at deployment build time. Never logs client IDs/tokens.
 */
import fs from "node:fs";
import path from "node:path";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error("Missing " + name + "; cannot render production CSP.");
  return value;
}

function httpsOrigin(name, value, allowPath = false) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(name + " must be a valid HTTPS URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) {
    throw new Error(name + " must use HTTPS and contain no embedded credentials, query or fragment.");
  }
  if (!allowPath && url.pathname !== "/") {
    throw new Error(name + " must be an HTTPS origin without a path.");
  }
  return url.origin;
}

const apiOrigin = httpsOrigin("VITE_API_BASE_URL", required("VITE_API_BASE_URL"));
const oidcOrigin = httpsOrigin("VITE_OIDC_AUTHORITY", required("VITE_OIDC_AUTHORITY"), true);
const headersPath = path.resolve("public", "_headers");
const current = fs.readFileSync(headersPath, "utf8");
const policyLine = current.split(/\r?\n/).find(line => /^\s*Content-Security-Policy:/i.test(line));
if (!policyLine) throw new Error("public/_headers is missing Content-Security-Policy.");
if (!/connect-src\s+[^;]+/i.test(policyLine)) throw new Error("Content-Security-Policy is missing connect-src.");
const rendered = policyLine.replace(/connect-src\s+[^;]+/i, "connect-src 'self' " + apiOrigin + " " + oidcOrigin);
const next = current.replace(policyLine, rendered);
if (next === current) throw new Error("Content-Security-Policy connect-src could not be rendered.");
fs.writeFileSync(headersPath, next, "utf8");
console.log("PORTAL_CSP_RENDER=PASS");
