import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const CHANNEL_SELECT =
  "id,name,channel_id,is_active,created_at,caption_override,caption_style";
const CHANNEL_SELECT_LEGACY = "id,name,channel_id,is_active,created_at";

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  channel_id: z.string().trim().min(1).max(120),
  is_active: z.boolean().optional(),
  caption_override: z.string().max(1000).optional().nullable(),
  caption_style: z.enum(["default", "title_override", "full_override"]).optional(),
});

const patchSchema = z.object({
  id: z.string().uuid(),
  is_active: z.boolean().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  caption_override: z.string().max(1000).optional().nullable(),
  caption_style: z.enum(["default", "title_override", "full_override"]).optional(),
});

function normalizeChannelId(raw: string): string {
  const value = raw.trim();
  if (!value) return value;
  if (value.startsWith("@")) return value;
  return value.replace(/^['"]|['"]$/g, "");
}

function migrationHint(message: string): string {
  if (/caption_override|caption_style|column/i.test(message)) {
    return " Apply supabase/migrations/025_telegram_channel_captions.sql in the SQL Editor.";
  }
  if (/telegram_channels|schema cache/i.test(message)) {
    return " Apply supabase/migrations/012_telegram_channels.sql in the SQL Editor.";
  }
  return "";
}

async function selectChannels(db: Awaited<ReturnType<typeof createAdminDataClient>>) {
  const primary = await db
    .from("telegram_channels")
    .select(CHANNEL_SELECT)
    .order("created_at", { ascending: true });

  if (!primary.error) return primary;

  if (/caption_override|caption_style|column/i.test(primary.error.message)) {
    const legacy = await db
      .from("telegram_channels")
      .select(CHANNEL_SELECT_LEGACY)
      .order("created_at", { ascending: true });
    if (!legacy.error) {
      return {
        ...legacy,
        data: (legacy.data ?? []).map((row) => ({
          ...row,
          caption_override: null,
          caption_style: "default",
        })),
      };
    }
    return legacy;
  }

  return primary;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await createAdminDataClient();
    const { data, error } = await selectChannels(db);

    if (error) {
      return NextResponse.json(
        { error: `${error.message}${migrationHint(error.message)}` },
        { status: 400 },
      );
    }

    return NextResponse.json({ data: data ?? [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide name and channel_id." }, { status: 400 });
  }

  const name = parsed.data.name;
  const channelId = normalizeChannelId(parsed.data.channel_id);
  const isActive = parsed.data.is_active ?? true;
  const captionOverride = parsed.data.caption_override?.trim() || null;
  const captionStyle = parsed.data.caption_style ?? "default";

  try {
    const db = await createAdminDataClient();
    const insertPayload: Record<string, unknown> = {
      name,
      channel_id: channelId,
      is_active: isActive,
      caption_override: captionOverride,
      caption_style: captionStyle,
    };

    let { data, error } = await db
      .from("telegram_channels")
      .insert(insertPayload)
      .select(CHANNEL_SELECT)
      .single();

    if (error && /caption_override|caption_style|column/i.test(error.message)) {
      const retry = await db
        .from("telegram_channels")
        .insert({ name, channel_id: channelId, is_active: isActive })
        .select(CHANNEL_SELECT_LEGACY)
        .single();
      if (!retry.error && retry.data) {
        data = { ...retry.data, caption_override: null, caption_style: "default" };
        error = null;
      } else {
        return NextResponse.json(
          {
            error: `${retry.error?.message || error.message}${migrationHint("caption_override")}`,
          },
          { status: 400 },
        );
      }
    }

    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        return NextResponse.json({ error: "That channel_id is already saved." }, { status: 409 });
      }
      return NextResponse.json(
        { error: `${error.message}${migrationHint(error.message)}` },
        { status: 400 },
      );
    }

    if (!data) {
      return NextResponse.json({ error: "Channel create failed." }, { status: 400 });
    }

    await writeAdminLog({
      action: "telegram.channel_create",
      details: { id: data.id, name: data.name, channel_id: data.channel_id },
    });

    return NextResponse.json({ data, message: "Channel added." }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}

/** DELETE with `{ id }` body or `?id=` query. */
export async function DELETE(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let id = request.nextUrl.searchParams.get("id") || "";
  if (!id) {
    try {
      const body = (await request.json()) as { id?: string };
      id = body.id || "";
    } catch {
      // query-only
    }
  }

  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Provide a valid channel id." }, { status: 400 });
  }

  try {
    const db = await createAdminDataClient();
    const { data, error } = await db
      .from("telegram_channels")
      .delete()
      .eq("id", id)
      .select("id,name,channel_id")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (!data) {
      return NextResponse.json({ error: "Channel not found." }, { status: 404 });
    }

    await writeAdminLog({
      action: "telegram.channel_delete",
      details: { id: data.id, name: data.name, channel_id: data.channel_id },
    });

    return NextResponse.json({ deleted: true, data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}

/** PATCH — toggle active and/or caption override settings. */
export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide id and at least one field to update." },
      { status: 400 },
    );
  }

  const patch: Record<string, unknown> = {};
  if (typeof parsed.data.is_active === "boolean") patch.is_active = parsed.data.is_active;
  if (parsed.data.name != null) patch.name = parsed.data.name;
  if (parsed.data.caption_style != null) patch.caption_style = parsed.data.caption_style;
  if (parsed.data.caption_override !== undefined) {
    const value = parsed.data.caption_override;
    patch.caption_override = typeof value === "string" ? value.trim() || null : null;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  try {
    const db = await createAdminDataClient();
    let { data, error } = await db
      .from("telegram_channels")
      .update(patch)
      .eq("id", parsed.data.id)
      .select(CHANNEL_SELECT)
      .maybeSingle();

    if (error && /caption_override|caption_style|column/i.test(error.message)) {
      // Allow active toggle without migration; block caption updates with hint.
      if ("caption_override" in patch || "caption_style" in patch) {
        return NextResponse.json(
          {
            error: `Caption overrides require migration 025.${migrationHint("caption_override")}`,
          },
          { status: 400 },
        );
      }
      const retry = await db
        .from("telegram_channels")
        .update({ is_active: patch.is_active, ...(patch.name ? { name: patch.name } : {}) })
        .eq("id", parsed.data.id)
        .select(CHANNEL_SELECT_LEGACY)
        .maybeSingle();
      data = retry.data
        ? { ...retry.data, caption_override: null, caption_style: "default" }
        : null;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json(
        { error: `${error.message}${migrationHint(error.message)}` },
        { status: 400 },
      );
    }
    if (!data) {
      return NextResponse.json({ error: "Channel not found." }, { status: 404 });
    }

    await writeAdminLog({
      action: "telegram.channel_update",
      details: { id: data.id, name: data.name, patch },
    });

    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}
