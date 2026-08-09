import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const buttonSchema = z.object({
  label: z.string().trim().min(1).max(64),
  url_template: z.string().trim().min(1).max(500),
  is_enabled: z.boolean().optional(),
  sort_order: z.number().int().min(0).max(999).optional(),
});

function migrationHint(message: string): string {
  return /telegram_post_buttons|telegram_post_settings|schema cache|relation/i.test(message)
    ? " Apply supabase/migrations/013_telegram_post_buttons.sql in the SQL Editor."
    : "";
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await createAdminDataClient();
    const [buttonsRes, settingsRes] = await Promise.all([
      db
        .from("telegram_post_buttons")
        .select("id,label,url_template,is_enabled,sort_order,created_at")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      db
        .from("telegram_post_settings")
        .select("include_category_buttons,updated_at")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    if (buttonsRes.error) {
      return NextResponse.json(
        { error: `${buttonsRes.error.message}${migrationHint(buttonsRes.error.message)}` },
        { status: 400 },
      );
    }

    return NextResponse.json({
      data: buttonsRes.data ?? [],
      settings: {
        include_category_buttons: settingsRes.data?.include_category_buttons ?? true,
        updated_at: settingsRes.data?.updated_at ?? null,
      },
      variables: [
        "{SITE_URL}",
        "{VIDEO_ID}",
        "{WATCH_URL}",
        "{VIDEO_TITLE}",
        "{CATEGORY_SLUG}",
        "{CATEGORY_NAME}",
      ],
    });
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

  const parsed = buttonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide label and url_template." }, { status: 400 });
  }

  try {
    const db = await createAdminDataClient();
    let sortOrder = parsed.data.sort_order;
    if (sortOrder == null) {
      const { data: existing } = await db
        .from("telegram_post_buttons")
        .select("sort_order")
        .order("sort_order", { ascending: false })
        .limit(1);
      sortOrder = (existing?.[0]?.sort_order ?? -1) + 1;
    }

    const { data, error } = await db
      .from("telegram_post_buttons")
      .insert({
        label: parsed.data.label,
        url_template: parsed.data.url_template,
        is_enabled: parsed.data.is_enabled ?? true,
        sort_order: sortOrder,
      })
      .select("id,label,url_template,is_enabled,sort_order,created_at")
      .single();

    if (error) {
      return NextResponse.json(
        { error: `${error.message}${migrationHint(error.message)}` },
        { status: 400 },
      );
    }

    await writeAdminLog({
      action: "telegram.button_create",
      details: { id: data.id, label: data.label },
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}

/** PATCH: update button, toggle, reorder, or settings. */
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

  const updateOne = z.object({
    action: z.literal("update").optional(),
    id: z.string().uuid(),
    label: z.string().trim().min(1).max(64).optional(),
    url_template: z.string().trim().min(1).max(500).optional(),
    is_enabled: z.boolean().optional(),
  });

  const reorder = z.object({
    action: z.literal("reorder"),
    ordered_ids: z.array(z.string().uuid()).min(1).max(50),
  });

  const settings = z.object({
    action: z.literal("settings"),
    include_category_buttons: z.boolean(),
  });

  try {
    const db = await createAdminDataClient();

    const asReorder = reorder.safeParse(body);
    if (asReorder.success) {
      for (let i = 0; i < asReorder.data.ordered_ids.length; i += 1) {
        const id = asReorder.data.ordered_ids[i];
        const { error } = await db
          .from("telegram_post_buttons")
          .update({ sort_order: i })
          .eq("id", id);
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 400 });
        }
      }
      await writeAdminLog({
        action: "telegram.button_reorder",
        details: { ordered_ids: asReorder.data.ordered_ids },
      });
      return NextResponse.json({ ok: true });
    }

    const asSettings = settings.safeParse(body);
    if (asSettings.success) {
      const { data, error } = await db
        .from("telegram_post_settings")
        .upsert({
          id: 1,
          include_category_buttons: asSettings.data.include_category_buttons,
          updated_at: new Date().toISOString(),
        })
        .select("include_category_buttons,updated_at")
        .single();
      if (error) {
        return NextResponse.json(
          { error: `${error.message}${migrationHint(error.message)}` },
          { status: 400 },
        );
      }
      await writeAdminLog({
        action: "telegram.button_settings",
        details: { include_category_buttons: data.include_category_buttons },
      });
      return NextResponse.json({ settings: data });
    }

    const asUpdate = updateOne.safeParse(body);
    if (!asUpdate.success) {
      return NextResponse.json(
        { error: "Use action=reorder | settings | or provide id to update." },
        { status: 400 },
      );
    }

    const patch: Record<string, unknown> = {};
    if (asUpdate.data.label != null) patch.label = asUpdate.data.label;
    if (asUpdate.data.url_template != null) patch.url_template = asUpdate.data.url_template;
    if (asUpdate.data.is_enabled != null) patch.is_enabled = asUpdate.data.is_enabled;
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }

    const { data, error } = await db
      .from("telegram_post_buttons")
      .update(patch)
      .eq("id", asUpdate.data.id)
      .select("id,label,url_template,is_enabled,sort_order,created_at")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (!data) {
      return NextResponse.json({ error: "Button not found." }, { status: 404 });
    }

    await writeAdminLog({
      action: "telegram.button_update",
      details: { id: data.id, patch },
    });

    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}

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
      // query only
    }
  }

  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Provide a valid button id." }, { status: 400 });
  }

  try {
    const db = await createAdminDataClient();
    const { data, error } = await db
      .from("telegram_post_buttons")
      .delete()
      .eq("id", id)
      .select("id,label")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (!data) {
      return NextResponse.json({ error: "Button not found." }, { status: 404 });
    }

    await writeAdminLog({
      action: "telegram.button_delete",
      details: { id: data.id, label: data.label },
    });

    return NextResponse.json({ deleted: true, data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}
