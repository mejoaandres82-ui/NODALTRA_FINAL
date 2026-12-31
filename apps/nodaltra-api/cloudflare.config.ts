import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

const productionHyperdriveId = process.env.CLOUDFLARE_HYPERDRIVE_ID;
const stagingHyperdriveId = process.env.CLOUDFLARE_STAGING_HYPERDRIVE_ID;

export default defineConfig(({ mode, isPreview }) => {
  const staging = mode === "staging";
  const productionOnly = staging !== true && isPreview !== true && (mode === 'production' || mode === undefined);

  const target = staging
    ? {
        workerName: "nodaltra-api-staging",
        hyperdriveId: stagingHyperdriveId,
        supabaseUrl: "https://xsiwxnjrfnnlujgfctsn.supabase.co",
        appOrigin: "https://nodaltra-api-staging.nodaltra-mx.workers.dev",
        rateLimitNamespace: {
          login: "1206102001",
          mutation: "1206102002",
          session: "1206102005",
          signup: "1206102003",
          agent: "1206102004"
        }
      }
    : {
        workerName: "nodaltra-api",
        hyperdriveId: productionHyperdriveId,
        supabaseUrl: "https://upjnqzfwujoebzwekpiw.supabase.co",
        appOrigin: "https://nodaltra-api.nodaltra-mx.workers.dev",
        rateLimitNamespace: {
          login: "1206101001",
          mutation: "1206101002",
          session: "1206101003",
          signup: "1206101004",
          agent: "1206101005"
        }
      };

  const requiresRuntimeBindings = staging || productionOnly;

  return {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    worker: defineWorker({
      name: target.workerName,
      entrypoint: "./src/index.mjs",
      triggers: requiresRuntimeBindings ? [
        // Non-hour-boundary execution respects MET Norway's global cadence and cache guidance.
        triggers.scheduled({ schedule: "17 */6 * * *" })
      ] : [],
      compatibilityDate: "2026-12-10",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "single-page-application",
        // Route requests through the Worker first. The entrypoint serves API
        // and health routes directly and delegates all other paths to ASSETS.
        // This avoids SPA fallback swallowing non-navigation health requests.
        runWorkerFirst: true
      },
      observability: {
        enabled: true,
        headSamplingRate: staging ? 1 : 0.1,
        redactQueryString: true,
        logs: {
          enabled: true,
          invocationLogs: true,
          persist: true
        },
        traces: {
          enabled: true,
          headSamplingRate: staging ? 0.25 : 0.05,
          persist: true
        }
      },
      env: {
        ASSETS: bindings.assets(),
        ...(requiresRuntimeBindings ? {
          ...(target.hyperdriveId
            ? { HYPERDRIVE: bindings.hyperdrive({ id: target.hyperdriveId }) }
            : {}),
          SUPABASE_URL: bindings.text(target.supabaseUrl),
          APP_ORIGIN: bindings.text(target.appOrigin),
          MET_NORWAY_USER_AGENT: bindings.text("NODALTRA-Weather/1.0 (+" + target.appOrigin + "/)"),
          SUPABASE_PUBLISHABLE_KEY: bindings.secret(),
          AUTH_LOGIN_LIMITER: bindings.rateLimit({
            namespace: target.rateLimitNamespace.login,
            simple: { limit: 10, period: 60 }
          }),
          AUTH_SESSION_LIMITER: bindings.rateLimit({
            namespace: target.rateLimitNamespace.session,
            simple: { limit: 60, period: 60 }
          }),
          AUTH_SIGNUP_LIMITER: bindings.rateLimit({
            namespace: target.rateLimitNamespace.signup,
            simple: { limit: 5, period: 60 }
          }),
          AI_AGENT_LIMITER: bindings.rateLimit({
            namespace: target.rateLimitNamespace.agent,
            simple: { limit: 10, period: 60 }
          }),
          MUTATION_LIMITER: bindings.rateLimit({
            namespace: target.rateLimitNamespace.mutation,
            simple: { limit: 60, period: 60 }
          })
        } : {})
      }
    })
  };
});
