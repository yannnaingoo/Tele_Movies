import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";

export const runtime = "nodejs";

type ScrapePayload = {
  category?: string;
  keyword?: string;
  page?: number;
  limit?: number;
  api_only?: boolean;
  active_providers?: string[];
};

const KNOWN_PROVIDERS = new Set(["eporner", "redtube", "xnxx", "xvideos"]);

function describeFetchError(error: unknown): { code: string; message: string } {
  if (error && typeof error === "object") {
    const err = error as { cause?: unknown; code?: string; message?: string };
    const cause = err.cause as { code?: string; message?: string } | undefined;
    const code = cause?.code || err.code || "FETCH_FAILED";
    const message = cause?.message || err.message || "Unknown fetch error";
    return { code: String(code), message: String(message) };
  }
  return { code: "FETCH_FAILED", message: String(error) };
}

function parsePayload(raw: unknown): ScrapePayload {
  if (!raw || typeof raw !== "object") return {};
  const body = raw as Record<string, unknown>;
  const payload: ScrapePayload = {};
  if (typeof body.category === "string" && body.category.trim()) {
    payload.category = body.category.trim();
  }
  if (typeof body.keyword === "string" && body.keyword.trim()) {
    payload.keyword = body.keyword.trim();
  }
  if (typeof body.page === "number" && Number.isFinite(body.page)) {
    payload.page = Math.max(1, Math.min(100, Math.floor(body.page)));
  } else if (typeof body.page === "string" && body.page.trim()) {
    const page = Number(body.page);
    if (Number.isFinite(page)) payload.page = Math.max(1, Math.min(100, Math.floor(page)));
  }
  if (typeof body.limit === "number" && Number.isFinite(body.limit)) {
    payload.limit = Math.max(1, Math.min(60, Math.floor(body.limit)));
  } else if (typeof body.limit === "string" && body.limit.trim()) {
    const limit = Number(body.limit);
    if (Number.isFinite(limit)) payload.limit = Math.max(1, Math.min(60, Math.floor(limit)));
  }
  if (typeof body.api_only === "boolean") payload.api_only = body.api_only;
  if (Array.isArray(body.active_providers)) {
    const providers = body.active_providers
      .map((item) => String(item || "").trim().toLowerCase())
      .filter((item, index, arr) => item && KNOWN_PROVIDERS.has(item) && arr.indexOf(item) === index);
    if (providers.length) payload.active_providers = providers;
  }
  return payload;
}

async function triggerScraper(payload: ScrapePayload) {
  const triggerUrl = process.env.SCRAPER_TRIGGER_URL?.trim();
  const token = process.env.SCRAPER_TRIGGER_TOKEN?.trim();

  if (!triggerUrl || !token) {
    return NextResponse.json(
      {
        error:
          "Configure SCRAPER_TRIGGER_URL and SCRAPER_TRIGGER_TOKEN in nextjs-frontend/.env.local (e.g. http://127.0.0.1:8000/run).",
        code: "SCRAPER_ENV_MISSING",
      },
      { status: 503 },
    );
  }

  try {
    const response = await fetch(triggerUrl, {
      method: "POST",
      headers: {
        "x-scraper-token": token,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    const bodyText = await response.text().catch(() => "");
    let workerJson: Record<string, unknown> | null = null;
    try {
      workerJson = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : null;
    } catch {
      workerJson = null;
    }

    if (!response.ok) {
      console.error("[discover/run] scraper worker non-OK response", {
        url: triggerUrl,
        status: response.status,
        body: bodyText.slice(0, 500),
      });
      return NextResponse.json(
        {
          error: `Scraper worker at ${triggerUrl} returned HTTP ${response.status}. Check the Python worker logs.`,
          code: "SCRAPER_HTTP_ERROR",
          url: triggerUrl,
          status: response.status,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      accepted: true,
      url: triggerUrl,
      options: workerJson?.options ?? payload,
      message: workerJson?.message,
    });
  } catch (error) {
    const { code, message } = describeFetchError(error);
    const offline =
      code === "ECONNREFUSED" ||
      code === "ENOTFOUND" ||
      code === "EHOSTUNREACH" ||
      code === "UND_ERR_CONNECT_TIMEOUT" ||
      code === "ABORT_ERR" ||
      /timeout/i.test(message);

    console.error("[discover/run] scraper worker unreachable", {
      url: triggerUrl,
      code,
      message,
    });

    return NextResponse.json(
      {
        error: offline
          ? `Python scraper worker is offline or unreachable at ${triggerUrl} (${code}). Start it with: cd python-scraper && .venv/bin/uvicorn src.api:app --host 127.0.0.1 --port 8000`
          : `Could not reach scraper worker at ${triggerUrl}: ${message} (${code})`,
        code,
        url: triggerUrl,
        offline: true,
      },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown = {};
  try {
    raw = await request.json();
  } catch {
    raw = {};
  }

  return triggerScraper(parsePayload(raw));
}
