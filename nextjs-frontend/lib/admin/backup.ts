import { createAdminDataClient } from "@/lib/supabase/server";

export const BACKUP_VERSION = 1;

export type BackupSectionId =
  | "telegram_channels"
  | "telegram_titles"
  | "telegram_post_settings"
  | "telegram_post_buttons"
  | "link_health_settings"
  | "ui_settings"
  | "site_identity"
  | "categories"
  | "nav_links";

export const BACKUP_SECTIONS: Array<{
  id: BackupSectionId;
  label: string;
  description: string;
  group: "telegram" | "ops" | "site";
}> = [
  {
    id: "telegram_channels",
    label: "Telegram channels",
    description: "Channel IDs, active flags, caption overrides",
    group: "telegram",
  },
  {
    id: "telegram_titles",
    label: "Telegram titles",
    description: "Caption title pool (pinned / used counts)",
    group: "telegram",
  },
  {
    id: "telegram_post_settings",
    label: "Telegram schedule & settings",
    description: "Daily schedule times, cron health, category-button toggle",
    group: "telegram",
  },
  {
    id: "telegram_post_buttons",
    label: "Telegram post buttons",
    description: "Inline keyboard button templates",
    group: "telegram",
  },
  {
    id: "link_health_settings",
    label: "Link health settings",
    description: "Broken-link auto-action mode and thresholds",
    group: "ops",
  },
  {
    id: "ui_settings",
    label: "UI / appearance",
    description: "Theme, colors, layout style",
    group: "site",
  },
  {
    id: "site_identity",
    label: "Site identity",
    description: "Brand name / logo settings",
    group: "site",
  },
  {
    id: "categories",
    label: "Categories",
    description: "Public category list (not video assignments)",
    group: "site",
  },
  {
    id: "nav_links",
    label: "Navigation links",
    description: "Public header navigation rows",
    group: "site",
  },
];

export type BackupPayload = {
  version: number;
  app: "mmtele";
  exportedAt: string;
  sections: Partial<Record<BackupSectionId, unknown>>;
};

function normalizeSections(input: string[] | BackupSectionId[] | undefined): BackupSectionId[] {
  const allowed = new Set(BACKUP_SECTIONS.map((s) => s.id));
  const list = (input ?? []).filter((id): id is BackupSectionId => allowed.has(id as BackupSectionId));
  if (list.length === 0) {
    return BACKUP_SECTIONS.filter((s) => s.group === "telegram").map((s) => s.id);
  }
  return [...new Set(list)];
}

export async function buildBackupPayload(
  sectionIds?: string[],
): Promise<BackupPayload> {
  const db = await createAdminDataClient();
  const sections = normalizeSections(sectionIds);
  const payload: BackupPayload = {
    version: BACKUP_VERSION,
    app: "mmtele",
    exportedAt: new Date().toISOString(),
    sections: {},
  };

  for (const id of sections) {
    switch (id) {
      case "telegram_channels": {
        const { data, error } = await db
          .from("telegram_channels")
          .select(
            "name,channel_id,is_active,caption_override,caption_style,created_at",
          )
          .order("created_at", { ascending: true });
        if (error && !/caption_override|caption_style|column/i.test(error.message)) {
          throw new Error(error.message);
        }
        if (error) {
          const legacy = await db
            .from("telegram_channels")
            .select("name,channel_id,is_active,created_at")
            .order("created_at", { ascending: true });
          if (legacy.error) throw new Error(legacy.error.message);
          payload.sections.telegram_channels = legacy.data ?? [];
        } else {
          payload.sections.telegram_channels = data ?? [];
        }
        break;
      }
      case "telegram_titles": {
        const { data, error } = await db
          .from("telegram_titles")
          .select("title,is_pinned,used_count,created_at")
          .order("created_at", { ascending: true });
        if (error) throw new Error(error.message);
        payload.sections.telegram_titles = data ?? [];
        break;
      }
      case "telegram_post_settings": {
        const { data, error } = await db
          .from("telegram_post_settings")
          .select(
            "include_category_buttons,daily_limit,schedule_times,timezone,schedule_state,cron_health,updated_at",
          )
          .eq("id", 1)
          .maybeSingle();
        if (error && /cron_health|daily_limit|schedule_times|column/i.test(error.message)) {
          const legacy = await db
            .from("telegram_post_settings")
            .select("*")
            .eq("id", 1)
            .maybeSingle();
          if (legacy.error) throw new Error(legacy.error.message);
          payload.sections.telegram_post_settings = legacy.data ?? null;
        } else if (error) {
          throw new Error(error.message);
        } else {
          payload.sections.telegram_post_settings = data ?? null;
        }
        break;
      }
      case "telegram_post_buttons": {
        const { data, error } = await db
          .from("telegram_post_buttons")
          .select("label,url_template,is_enabled,sort_order,created_at")
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true });
        if (error) throw new Error(error.message);
        payload.sections.telegram_post_buttons = data ?? [];
        break;
      }
      case "link_health_settings": {
        const { data, error } = await db
          .from("link_health_settings")
          .select("enabled,action,fail_threshold,batch_limit,updated_at")
          .eq("id", 1)
          .maybeSingle();
        if (error) {
          if (/link_health_settings|schema cache|relation/i.test(error.message)) {
            payload.sections.link_health_settings = null;
          } else {
            throw new Error(error.message);
          }
        } else {
          payload.sections.link_health_settings = data ?? null;
        }
        break;
      }
      case "ui_settings": {
        const { data, error } = await db.from("ui_settings").select("*").eq("id", 1).maybeSingle();
        if (error) throw new Error(error.message);
        payload.sections.ui_settings = data ?? null;
        break;
      }
      case "site_identity": {
        const { data, error } = await db.from("site_identity").select("*").eq("id", 1).maybeSingle();
        if (error) {
          if (/site_identity|schema cache|relation/i.test(error.message)) {
            payload.sections.site_identity = null;
          } else {
            throw new Error(error.message);
          }
        } else {
          payload.sections.site_identity = data ?? null;
        }
        break;
      }
      case "categories": {
        const { data, error } = await db
          .from("categories")
          .select("slug,name,sort_order")
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true });
        if (error) throw new Error(error.message);
        payload.sections.categories = data ?? [];
        break;
      }
      case "nav_links": {
        const { data, error } = await db
          .from("nav_links")
          .select("*")
          .order("sort_order", { ascending: true });
        if (error) {
          if (/nav_links|schema cache|relation/i.test(error.message)) {
            payload.sections.nav_links = [];
          } else {
            throw new Error(error.message);
          }
        } else {
          // Strip internal ids for portable backup when present
          payload.sections.nav_links = (data ?? []).map((row) => {
            const { id: _id, ...rest } = row as Record<string, unknown>;
            return rest;
          });
        }
        break;
      }
      default:
        break;
    }
  }

  return payload;
}

export type ImportResult = {
  imported: Partial<Record<BackupSectionId, number | "ok" | "skipped">>;
  warnings: string[];
};

export async function importBackupPayload(
  raw: unknown,
  sectionIds?: string[],
): Promise<ImportResult> {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid backup JSON.");
  }
  const body = raw as BackupPayload;
  if (body.app && body.app !== "mmtele") {
    throw new Error("This backup file is not an mmtele export.");
  }
  if (typeof body.version === "number" && body.version > BACKUP_VERSION) {
    throw new Error(`Unsupported backup version ${body.version}.`);
  }
  if (!body.sections || typeof body.sections !== "object") {
    throw new Error("Backup file has no sections.");
  }

  const wanted = normalizeSections(
    sectionIds ?? (Object.keys(body.sections) as BackupSectionId[]),
  );
  const db = await createAdminDataClient();
  const imported: ImportResult["imported"] = {};
  const warnings: string[] = [];

  for (const id of wanted) {
    const section = body.sections[id];
    if (section === undefined) {
      warnings.push(`Section “${id}” missing from file — skipped.`);
      imported[id] = "skipped";
      continue;
    }

    switch (id) {
      case "telegram_channels": {
        const rows = Array.isArray(section) ? section : [];
        let count = 0;
        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const r = row as Record<string, unknown>;
          const channelId = String(r.channel_id || "").trim();
          const name = String(r.name || "").trim();
          if (!channelId || !name) continue;
          const patch: Record<string, unknown> = {
            name,
            channel_id: channelId,
            is_active: Boolean(r.is_active ?? true),
          };
          if ("caption_override" in r) patch.caption_override = r.caption_override ?? null;
          if ("caption_style" in r) patch.caption_style = r.caption_style ?? "default";
          const { error } = await db.from("telegram_channels").upsert(patch, {
            onConflict: "channel_id",
          });
          if (error && /caption_override|caption_style|column/i.test(error.message)) {
            const retry = await db.from("telegram_channels").upsert(
              { name, channel_id: channelId, is_active: Boolean(r.is_active ?? true) },
              { onConflict: "channel_id" },
            );
            if (retry.error) throw new Error(retry.error.message);
          } else if (error) {
            throw new Error(error.message);
          }
          count += 1;
        }
        imported[id] = count;
        break;
      }
      case "telegram_titles": {
        const rows = Array.isArray(section) ? section : [];
        let count = 0;
        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const r = row as Record<string, unknown>;
          const title = String(r.title || "").trim();
          if (!title) continue;
          const { error } = await db.from("telegram_titles").upsert(
            {
              title,
              is_pinned: Boolean(r.is_pinned),
              used_count:
                typeof r.used_count === "number" && Number.isFinite(r.used_count)
                  ? Math.max(0, Math.floor(r.used_count))
                  : 0,
            },
            { onConflict: "title", ignoreDuplicates: false },
          );
          if (error) {
            // ignoreDuplicates false updates; if unique conflict without upsert support, try insert
            const insert = await db.from("telegram_titles").insert({
              title,
              is_pinned: Boolean(r.is_pinned),
              used_count: 0,
            });
            if (insert.error && !/duplicate|unique/i.test(insert.error.message)) {
              throw new Error(insert.error.message);
            }
          }
          count += 1;
        }
        imported[id] = count;
        break;
      }
      case "telegram_post_settings": {
        if (!section || typeof section !== "object") {
          imported[id] = "skipped";
          break;
        }
        const r = section as Record<string, unknown>;
        const patch: Record<string, unknown> = {
          id: 1,
          updated_at: new Date().toISOString(),
        };
        if ("include_category_buttons" in r) {
          patch.include_category_buttons = Boolean(r.include_category_buttons);
        }
        if ("daily_limit" in r) patch.daily_limit = r.daily_limit;
        if ("schedule_times" in r) patch.schedule_times = r.schedule_times;
        if ("timezone" in r) patch.timezone = r.timezone;
        if ("schedule_state" in r) patch.schedule_state = r.schedule_state;
        // Do not restore cron_health runtime heartbeat by default.
        const { error } = await db.from("telegram_post_settings").upsert(patch);
        if (error) throw new Error(error.message);
        imported[id] = "ok";
        break;
      }
      case "telegram_post_buttons": {
        const rows = Array.isArray(section) ? section : [];
        await db.from("telegram_post_buttons").delete().neq("id", "00000000-0000-0000-0000-000000000000");
        let count = 0;
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i];
          if (!row || typeof row !== "object") continue;
          const r = row as Record<string, unknown>;
          const label = String(r.label || "").trim();
          const url = String(r.url_template || "").trim();
          if (!label || !url) continue;
          const { error } = await db.from("telegram_post_buttons").insert({
            label,
            url_template: url,
            is_enabled: Boolean(r.is_enabled ?? true),
            sort_order: typeof r.sort_order === "number" ? r.sort_order : i,
          });
          if (error) throw new Error(error.message);
          count += 1;
        }
        imported[id] = count;
        warnings.push("Telegram buttons were replaced with the backup set.");
        break;
      }
      case "link_health_settings": {
        if (!section || typeof section !== "object") {
          imported[id] = "skipped";
          break;
        }
        const r = section as Record<string, unknown>;
        const { error } = await db.from("link_health_settings").upsert({
          id: 1,
          enabled: Boolean(r.enabled ?? true),
          action: r.action ?? "disable",
          fail_threshold: r.fail_threshold ?? 2,
          batch_limit: r.batch_limit ?? 40,
          updated_at: new Date().toISOString(),
        });
        if (error) {
          if (/link_health_settings|schema cache|relation/i.test(error.message)) {
            warnings.push("link_health_settings table missing — apply migration 027.");
            imported[id] = "skipped";
          } else {
            throw new Error(error.message);
          }
        } else {
          imported[id] = "ok";
        }
        break;
      }
      case "ui_settings": {
        if (!section || typeof section !== "object") {
          imported[id] = "skipped";
          break;
        }
        const r = { ...(section as Record<string, unknown>) };
        delete r.updated_at;
        delete r.id;
        const { error } = await db.from("ui_settings").upsert({
          ...r,
          id: 1,
          updated_at: new Date().toISOString(),
        } as Record<string, unknown>);
        if (error) throw new Error(error.message);
        imported[id] = "ok";
        break;
      }
      case "site_identity": {
        if (!section || typeof section !== "object") {
          imported[id] = "skipped";
          break;
        }
        const r = { ...(section as Record<string, unknown>), id: 1 };
        const { error } = await db.from("site_identity").upsert(r);
        if (error) {
          if (/site_identity|schema cache|relation/i.test(error.message)) {
            warnings.push("site_identity table missing — skipped.");
            imported[id] = "skipped";
          } else {
            throw new Error(error.message);
          }
        } else {
          imported[id] = "ok";
        }
        break;
      }
      case "categories": {
        const rows = Array.isArray(section) ? section : [];
        let count = 0;
        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const r = row as Record<string, unknown>;
          const slug = String(r.slug || "").trim();
          const name = String(r.name || "").trim();
          if (!slug || !name) continue;
          const { error } = await db.from("categories").upsert(
            {
              slug,
              name,
              sort_order: typeof r.sort_order === "number" ? r.sort_order : 0,
            },
            { onConflict: "slug" },
          );
          if (error) throw new Error(error.message);
          count += 1;
        }
        imported[id] = count;
        break;
      }
      case "nav_links": {
        const rows = Array.isArray(section) ? section : [];
        // Replace portable nav set
        const existing = await db.from("nav_links").select("id");
        if (!existing.error && (existing.data?.length ?? 0) > 0) {
          await db.from("nav_links").delete().neq("id", "00000000-0000-0000-0000-000000000000");
        }
        let count = 0;
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i];
          if (!row || typeof row !== "object") continue;
          const r = row as Record<string, unknown>;
          const { id: _id, ...rest } = r;
          const { error } = await db.from("nav_links").insert({
            ...rest,
            sort_order: typeof rest.sort_order === "number" ? rest.sort_order : i,
          });
          if (error) throw new Error(error.message);
          count += 1;
        }
        imported[id] = count;
        warnings.push("Navigation links were replaced with the backup set.");
        break;
      }
      default:
        break;
    }
  }

  return { imported, warnings };
}
