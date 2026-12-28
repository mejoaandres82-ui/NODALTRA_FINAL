import { bindings, defineConfig, defineWorker } from "cf/config";

const hyperdriveId = process.env.CLOUDFLARE_HYPERDRIVE_ID;

export default defineConfig(({ isPreview }) => {
  const productionOnly = isPreview !== true;

  return {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    worker: defineWorker({
      name: "nodaltra-api",
      entrypoint: "./src/index.mjs",
      compatibilityDate: "2026-12-10",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*", "/healthz", "/readyz"]
      },
      observability: {
        enabled: true,
        headSamplingRate: 0.1,
        redactQueryString: true,
        logs: {
          enabled: true,
          invocationLogs: true,
          persist: true
        },
        traces: {
          enabled: true,
          headSamplingRate: 0.05,
          persist: true
        }
      },
      env: {
        ASSETS: bindings.assets(),
        ...(productionOnly ? {
          ...(hyperdriveId ? { HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }) } : {}),
          SUPABASE_URL: bindings.text("https://upjnqzfwujoebzwekpiw.supabase.co"),
          APP_ORIGIN: bindings.text("https://nodaltra-api.koffein.workers.dev"),
          SUPABASE_PUBLISHABLE_KEY: bindings.secret(),
          AUTH_LOGIN_LIMITER: bindings.rateLimit({
            namespace: "1206101001",
            simple: { limit: 10, period: 60 }
          }),
          AUTH_SIGNUP_LIMITER: bindings.rateLimit({
            namespace: "1206101003",
            simple: { limit: 5, period: 60 }
          }),
          AI_AGENT_LIMITER: bindings.rateLimit({
            namespace: "1206101004",
            simple: { limit: 10, period: 60 }
          }),
          MUTATION_LIMITER: bindings.rateLimit({
            namespace: "1206101002",
            simple: { limit: 60, period: 60 }
          })
        } : {})
      }
    })
  };
});