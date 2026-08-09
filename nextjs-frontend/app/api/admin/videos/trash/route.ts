import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { cleanupVideoMedia } from "@/lib/videos/cleanupMedia";

export const runtime = "nodejs";

const bulkSchema = z.object({
  ids: z.array(z.string().uuid()).max(500).optional(),
  all: z.boolean().optional(),
  action: z.enum(["restore", "delete"]).optional(),
});

export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await createAdminDataClient();
    const params = request.nextUrl.searchParams;
    const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
    const pageSize = Math.min(Math.max(Number(params.get("pageSize") ?? "50") || 50, 1), 100);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { data, error, count } = await db
      .from("videos")
      .select(
        "id,title,thumbnail_url,source_url,deleted_at,created_at,status",
        { count: "exact" },
      )
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .range(from, to);

    const total = count ?? 0;
    return NextResponse.json(
      {
        data,
        error: error?.message,
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
      { status: error ? 400 : 200 },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

/** Bulk restore trashed videos. Body: `{ ids: string[] }` or `{ all: true }`. */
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

  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide ids[] or all:true" }, { status: 400 });
  }

  const action = parsed.data.action ?? "restore";
  if (action !== "restore") {
    return NextResponse.json({ error: "Use DELETE for permanent bulk delete." }, { status: 400 });
  }

  try {
    const db = await createAdminDataClient();
    const ids = await resolveTrashIds(db, parsed.data);
    if (ids.length === 0) {
      return NextResponse.json({ restored: 0, message: "No trashed videos matched." });
    }

    const now = new Date().toISOString();
    const { data, error } = await db
      .from("videos")
      .update({ deleted_at: null, updated_at: now })
      .in("id", ids)
      .not("deleted_at", "is", null)
      .select("id,title");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await writeAdminLog({
      action: "video.bulk_restore",
      details: { count: data?.length ?? 0, ids: (data ?? []).map((row) => row.id) },
    });

    return NextResponse.json({
      restored: data?.length ?? 0,
      data: data ?? [],
      message: `Restored ${data?.length ?? 0} video(s).`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

/**
 * Bulk permanent delete.
 * Body: `{ ids: string[] }` or `{ all: true }`
 * Also accepts `?all=true` for empty-trash convenience.
 */
export async function DELETE(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const urlAll = request.nextUrl.searchParams.get("all") === "true";

  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success && !urlAll) {
    return NextResponse.json({ error: "Provide ids[] or all:true" }, { status: 400 });
  }

  const payload = parsed.success ? parsed.data : { all: true as const };

  try {
    const db = await createAdminDataClient();
    const ids = await resolveTrashIds(db, {
      ids: payload.ids,
      all: urlAll || payload.all,
    });

    if (ids.length === 0) {
      return NextResponse.json({ deleted: 0, message: "Trash is already empty." });
    }

    const { data: videos, error: loadError } = await db
      .from("videos")
      .select("id,title,stream_url,embed_url,thumbnail_url")
      .in("id", ids)
      .not("deleted_at", "is", null);

    if (loadError) {
      return NextResponse.json({ error: loadError.message }, { status: 400 });
    }

    const rows = videos ?? [];
    const removedMedia: string[] = [];
    for (const video of rows) {
      const removed = await cleanupVideoMedia([
        video.stream_url,
        video.embed_url,
        video.thumbnail_url,
      ]);
      removedMedia.push(...removed);
    }

    const deleteIds = rows.map((row) => row.id);
    const { error: deleteError } = await db
      .from("videos")
      .delete()
      .in("id", deleteIds)
      .not("deleted_at", "is", null);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 400 });
    }

    await writeAdminLog({
      action: urlAll || payload.all ? "video.empty_trash" : "video.bulk_delete",
      details: {
        count: deleteIds.length,
        ids: deleteIds,
        titles: rows.map((row) => row.title),
      },
    });

    return NextResponse.json({
      deleted: deleteIds.length,
      removed_media: removedMedia,
      message: `Permanently deleted ${deleteIds.length} video(s).`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

async function resolveTrashIds(
  db: Awaited<ReturnType<typeof createAdminDataClient>>,
  input: { ids?: string[]; all?: boolean },
): Promise<string[]> {
  if (input.all) {
    const { data, error } = await db.from("videos").select("id").not("deleted_at", "is", null);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => row.id);
  }

  const ids = [...new Set(input.ids ?? [])];
  if (ids.length === 0) return [];

  const { data, error } = await db
    .from("videos")
    .select("id")
    .in("id", ids)
    .not("deleted_at", "is", null);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.id);
}
