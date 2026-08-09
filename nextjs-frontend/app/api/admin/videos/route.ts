import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";
import { videoSchema } from "@/lib/validation/ads";

const toSlug = (title: string) =>
  `${title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 90) || "video"}-${crypto.randomUUID().slice(0, 8)}`;

const LIST_SELECT =
  "id,title,description,source_url,stream_url,embed_url,thumbnail_url,created_at,status,is_active,views";

export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const params = request.nextUrl.searchParams;
    const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
    const pageSize = Math.min(Math.max(Number(params.get("pageSize") ?? "10") || 10, 1), 50);
    const q = (params.get("q") ?? "").trim();
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = db
      .from("videos")
      .select(LIST_SELECT, { count: "exact" })
      .eq("status", "published")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (q) {
      const safe = q.replace(/[%*,]/g, " ").trim();
      if (safe) {
        query = query.or(`title.ilike.%${safe}%,source_url.ilike.%${safe}%`);
      }
    }

    const { data: videos, error, count } = await query.range(from, to);

    if (error) {
      logDataStoreError("api/admin/videos", error);
      return NextResponse.json({ error: formatDataStoreError(error) }, { status: 503 });
    }

    const { data: categories, error: catError } = await db
      .from("categories")
      .select("id,slug,name,sort_order")
      .order("sort_order")
      .order("name");

    const videoIds = (videos ?? []).map((v) => v.id as string);
    const { data: links } =
      catError || videoIds.length === 0
        ? { data: [] as { video_id: string; category_id: string }[] }
        : await db.from("video_categories").select("video_id,category_id").in("video_id", videoIds);

    const categoryIdsByVideo = new Map<string, string[]>();
    for (const link of links ?? []) {
      const list = categoryIdsByVideo.get(link.video_id) ?? [];
      list.push(link.category_id);
      categoryIdsByVideo.set(link.video_id, list);
    }

    const data = (videos ?? []).map((video) => ({
      ...video,
      category_ids: categoryIdsByVideo.get(video.id) ?? [],
    }));

    const total = count ?? 0;
    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

    return NextResponse.json({
      data,
      categories: catError ? [] : categories ?? [],
      categories_error: catError ? formatDataStoreError(catError) : undefined,
      page,
      pageSize,
      total,
      totalPages,
    });
  } catch (error) {
    logDataStoreError("api/admin/videos", error);
    return NextResponse.json({ error: formatDataStoreError(error) }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = videoSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { id, category_ids, ...video } = parsed.data;
  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: formatDataStoreError(error) },
      { status: 503 },
    );
  }
  const payload: Record<string, unknown> = {
    title: video.title,
    description: video.description || null,
    source_url: video.source_url,
    stream_url: video.stream_url || null,
    embed_url: video.embed_url || null,
    thumbnail_url: video.thumbnail_url || null,
    source_name: "manual",
  };
  if (id) {
    payload.updated_at = new Date().toISOString();
  } else {
    payload.slug = toSlug(video.title);
    payload.status = "published";
    payload.deleted_at = null;
  }
  const query = id
    ? db.from("videos").update(payload).eq("id", id).is("deleted_at", null)
    : db.from("videos").insert(payload);
  const { data, error } = await query.select().single();
  if (error || !data) {
    logDataStoreError("api/admin/videos POST", error ?? new Error("Save failed"));
    return NextResponse.json({ error: formatDataStoreError(error ?? "Save failed") }, { status: 503 });
  }

  if (category_ids) {
    await db.from("video_categories").delete().eq("video_id", data.id);
    if (category_ids.length > 0) {
      const rows = category_ids.map((category_id) => ({ video_id: data.id, category_id }));
      const { error: linkError } = await db.from("video_categories").insert(rows);
      if (linkError) {
        return NextResponse.json(
          { data, error: `Video saved but categories failed: ${linkError.message}` },
          { status: 400 },
        );
      }
    }
  }

  await writeAdminLog({
    action: id ? "video.update" : "video.create",
    details: { id: data.id, title: data.title },
  });
  return NextResponse.json({ data });
}
