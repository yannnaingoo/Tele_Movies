// Custom Cloudflare Worker entry: Next.js (OpenNext) + Cron Triggers.
// Built after `npm run cf:build`. Excludes Next.js `tsc`.

import { default as handler } from "./.open-next/worker.js";

/**
 * Copy Worker Variables/Secrets onto process.env so Next.js server code
 * (hasSupabaseConfig, createClient, etc.) can read them on Cloudflare.
 * Build-time "Build variables" alone are not enough for runtime.
 */
function populateProcessEnv(env) {
  if (!env || typeof env !== "object") return;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    // Prefer Worker dashboard values for app config/secrets.
    process.env[key] = trimmed;
  }
}

function cronPath(cron) {
  if (cron === "*/15 * * * *") return "/api/cron/telegram-post";
  if (cron === "30 3 * * *") return "/api/cron/check-links";
  if (cron === "15 */6 * * *") return "/api/cron/scrape";
  return null;
}

async function invokeCron(path, env, ctx) {
  const secret = String(env.CRON_SECRET || process.env.CRON_SECRET || "").trim();
  if (!secret) {
    console.error("[cron] CRON_SECRET is not set — skipping", path);
    return;
  }

  const request = new Request(`https://internal${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      "x-cron-secret": secret,
    },
  });

  const selfFetch = env.WORKER_SELF_REFERENCE?.fetch?.bind(env.WORKER_SELF_REFERENCE);
  const run = selfFetch ? selfFetch(request) : handler.fetch(request, env, ctx);

  ctx.waitUntil(
    Promise.resolve(run)
      .then(async (response) => {
        const text = await response.text().catch(() => "");
        console.log(`[cron] ${path} → ${response.status} ${text.slice(0, 200)}`);
      })
      .catch((error) => {
        console.error(`[cron] ${path} failed`, error);
      }),
  );
}

export default {
  async fetch(request, env, ctx) {
    populateProcessEnv(env);
    return handler.fetch(request, env, ctx);
  },

  async scheduled(controller, env, ctx) {
    populateProcessEnv(env);
    const path = cronPath(controller.cron);
    if (!path) {
      console.log("[cron] Unhandled expression", controller.cron);
      return;
    }
    await invokeCron(path, env, ctx);
  },
};

export { DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";
