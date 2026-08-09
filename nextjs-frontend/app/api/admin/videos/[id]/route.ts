import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { cleanupVideoMedia } from "@/lib/videos/cleanupMedia";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_: Request, { params }: Params) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "Missing video id" }, { status: 400 });
  }

  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }

  const { data: video, error: loadError } = await db
    .from("videos")
    .select("id,title,stream_url,embed_url,thumbnail_url,deleted_at")
    .eq("id", id)
    .not("deleted_at", "is", null)
    .maybeSingle();

  if (loadError) {
    return NextResponse.json({ error: loadError.message }, { status: 400 });
  }
  if (!video) {
    return NextResponse.json(
      { error: "Only trashed videos can be permanently deleted. Move the video to Trash first." },
      { status: 404 },
    );
  }

  const removedMedia = await cleanupVideoMedia([
    video.stream_url,
    video.embed_url,
    video.thumbnail_url,
  ]);

  const { error: deleteError } = await db.from("videos").delete().eq("id", id).not("deleted_at", "is", null);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 400 });
  }

  await writeAdminLog({
    action: "video.delete",
    details: { id: video.id, title: video.title },
  });

  return NextResponse.json({
    data: { id: video.id, title: video.title },
    removed_media: removedMedia,
    message: "Video permanently deleted.",
  });
}
