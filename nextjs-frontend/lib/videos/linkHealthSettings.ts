import { createAdminDataClient } from "@/lib/supabase/server";

export type LinkHealthAction = "disable" | "unpublish" | "flag_only";

export type LinkHealthSettings = {
  enabled: boolean;
  action: LinkHealthAction;
  failThreshold: number;
  batchLimit: number;
  updatedAt: string | null;
};

export const DEFAULT_LINK_HEALTH_SETTINGS: LinkHealthSettings = {
  enabled: true,
  action: "disable",
  failThreshold: 2,
  batchLimit: 40,
  updatedAt: null,
};

function normalizeAction(raw: unknown): LinkHealthAction {
  if (raw === "unpublish" || raw === "flag_only" || raw === "disable") return raw;
  return "disable";
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export async function loadLinkHealthSettings(
  db?: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<LinkHealthSettings> {
  try {
    const client = db ?? (await createAdminDataClient());
    const { data, error } = await client
      .from("link_health_settings")
      .select("enabled,action,fail_threshold,batch_limit,updated_at")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      if (/link_health_settings|schema cache|relation/i.test(error.message)) {
        return DEFAULT_LINK_HEALTH_SETTINGS;
      }
      throw new Error(error.message);
    }
    if (!data) return DEFAULT_LINK_HEALTH_SETTINGS;

    return {
      enabled: data.enabled ?? true,
      action: normalizeAction(data.action),
      failThreshold: clampInt(data.fail_threshold, 1, 10, 2),
      batchLimit: clampInt(data.batch_limit, 1, 100, 40),
      updatedAt: data.updated_at ?? null,
    };
  } catch {
    return DEFAULT_LINK_HEALTH_SETTINGS;
  }
}

export async function saveLinkHealthSettings(input: {
  enabled?: boolean;
  action?: LinkHealthAction;
  failThreshold?: number;
  batchLimit?: number;
}): Promise<LinkHealthSettings> {
  const current = await loadLinkHealthSettings();
  const next: LinkHealthSettings = {
    enabled: typeof input.enabled === "boolean" ? input.enabled : current.enabled,
    action: input.action ? normalizeAction(input.action) : current.action,
    failThreshold:
      input.failThreshold != null
        ? clampInt(input.failThreshold, 1, 10, current.failThreshold)
        : current.failThreshold,
    batchLimit:
      input.batchLimit != null
        ? clampInt(input.batchLimit, 1, 100, current.batchLimit)
        : current.batchLimit,
    updatedAt: new Date().toISOString(),
  };

  const db = await createAdminDataClient();
  const { data, error } = await db
    .from("link_health_settings")
    .upsert({
      id: 1,
      enabled: next.enabled,
      action: next.action,
      fail_threshold: next.failThreshold,
      batch_limit: next.batchLimit,
      updated_at: next.updatedAt,
    })
    .select("enabled,action,fail_threshold,batch_limit,updated_at")
    .single();

  if (error) {
    throw new Error(
      /link_health_settings|schema cache|relation/i.test(error.message)
        ? `${error.message} Apply supabase/migrations/027_link_health_settings.sql in the SQL editor.`
        : error.message,
    );
  }

  return {
    enabled: data.enabled ?? next.enabled,
    action: normalizeAction(data.action),
    failThreshold: clampInt(data.fail_threshold, 1, 10, next.failThreshold),
    batchLimit: clampInt(data.batch_limit, 1, 100, next.batchLimit),
    updatedAt: data.updated_at ?? next.updatedAt,
  };
}
