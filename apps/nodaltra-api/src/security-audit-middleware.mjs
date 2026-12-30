import { createPgPool, withTransaction } from "./db.mjs";
import { requireUser } from "./auth.mjs";
import { authorizeScope } from "./authorization.mjs";
import { scopeHeaders } from "./http.mjs";
import { appendSecurityAudit } from "./security-audit.mjs";
import { classifySensitiveRequest } from "./security-audit-policy.mjs";

const poolFor = env => createPgPool(env);

/** Record sensitive API activity after the route has produced its outcome. Payloads and secrets are never logged. */
export async function recordSensitiveRequest(context, status, errorCode = null) {
  const target = classifySensitiveRequest(context.req.method, context.req.path);
  if (!target) return;
  const env = context.env || {};
  let user;
  try {
    user = await requireUser(context, env);
  } catch {
    return;
  }
  const scope = scopeHeaders(context);
  if (!scope.tenantId || !scope.locationId) return;
  try {
    await withTransaction(poolFor(env), async client => {
      const authorization = await authorizeScope(client, {
        userId: user.userId,
        tenantId: scope.tenantId,
        locationId: scope.locationId
      }, null);
      const failed = Number(status) >= 400 || Boolean(errorCode);
      await appendSecurityAudit(client, context, user, authorization, {
        action: failed ? target.resourceType + ".denied" : target.action,
        resourceType: target.resourceType,
        resourceId: context.req.path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)?.[0] || null,
        decision: failed ? "deny" : "allow",
        reasonCode: failed ? (errorCode || "HTTP_" + String(status).replace(/[^0-9]/g, "").slice(0, 3)) : null,
        metadata: {
          method: context.req.method,
          endpoint: target.endpoint,
          status: Number(status) || 0
        }
      });
    });
  } catch {
    // The business response must remain intact if the audit database is unavailable.
  }
}
