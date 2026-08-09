// Custom Cloudflare Worker entry: Next.js (OpenNext) + Cron Triggers.
// Built after `npm run cf:build`. Excluded from Next.js `tsc`.

import { default as handler } from "./.open-next/worker.js";

function cronPath(cron) {
  if (cron === "*/15 * * * *") return "/api/cron/telegram-post";
  if (cron === "30 3 * * *") return "/api/cron/check-links";
  if (cron === "15 */6 * * *") return "/api/cron/scrape";
  return null;
}

async function invokeCron(path, env, ctx) {
  const secret = String(env.CRON_SECRET || "").trim();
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
  fetch: handler.fetch.bind(handler),

  async scheduled(controller, env, ctx) {
    const path = cronPath(controller.cron);
    if (!path) {
      console.log("[cron] Unhandled expression", controller.cron);
      return;
    }
    await invokeCron(path, env, ctx);
  },
};

// OpenNext may export these for cache/queue features — re-export when present.
export { DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";
