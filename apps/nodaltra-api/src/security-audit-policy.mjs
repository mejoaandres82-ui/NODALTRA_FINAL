const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/ig;

export function requiresAal2ForSensitiveMutation(method, path) {
  const verb = String(method || "GET").toUpperCase();
  const route = String(path || "");
  if (!["POST","PUT","PATCH","DELETE"].includes(verb)) return false;
  if (route.startsWith("/api/auth/mfa/")) return false;
  // The historic restaurant/public QR catalogue routes are explicitly disabled.
  if (route === "/api/catalog/public-access" || route.startsWith("/api/catalog/public-access/") || route === "/api/catalog/import-menu") return false;
  if (route === "/api/members/invitations/accept") return false;
  if (/^\/api\/(platform|catalog|members|devices)\//.test(route)) return true;
  if (/^\/api\/economic\/(purchase-orders|payments|marketplace\/orders)\b/.test(route)) return true;
  if (/^\/api\/economic\/routes\/[^/]+\/dispatch$/.test(route)) return true;
  if (/^\/api\/economic\/shipments\/[^/]+\/status$/.test(route)) return true;
  if (route.startsWith("/api/agro/network/") || route.startsWith("/api/field/")) return true;
  if (route.startsWith("/api/agents/") && route !== "/api/agents/assist") return true;
  return false;
}

export function classifySensitiveRequest(method, path) {
  const verb = String(method || "GET").toUpperCase();
  const route = String(path || "");
  if (!route.startsWith("/api/")) return null;
  if (/^\/api\/(economic|problems|security)(\/|$)/.test(route)) return null;

  // These membership mutations already append their own domain-specific audit events in P2.
  if (verb === "POST" && route === "/api/members/invitations") return null;
  if (verb === "POST" && /^\/api\/members\/invitations\/[^/]+\/revoke$/.test(route)) return null;
  if (verb === "POST" && /^\/api\/members\/[^/]+\/suspend$/.test(route)) return null;

  let resourceType = null;
  if (route.startsWith("/api/auth/mfa/")) resourceType = "mfa-factor";
  else if (route.startsWith("/api/platform/")) resourceType = "platform";
  else if (route.startsWith("/api/catalog/")) resourceType = "catalog";
  else if (route.startsWith("/api/members/")) resourceType = "membership";
  else if (route.startsWith("/api/devices/")) resourceType = "device";
  else if (route.startsWith("/api/field/intakes")) resourceType = "field-intake";
  else if (route.startsWith("/api/field/signals") || route.startsWith("/api/agents/")) resourceType = "producer-signal";
  else if (route.startsWith("/api/agro/") || route.startsWith("/api/ops/flow-events")) resourceType = "agro-record";
  if (!resourceType) return null;

  const hasId = UUID.test(route);
  UUID.lastIndex = 0;
  const operation = verb === "GET" ? (hasId ? "read" : "list")
    : verb === "POST" ? "mutate"
    : verb === "PUT" || verb === "PATCH" ? "update"
    : verb === "DELETE" ? "delete" : "request";
  return Object.freeze({
    resourceType,
    action: resourceType + "." + operation,
    endpoint: route.replace(UUID, ":id")
  });
}
