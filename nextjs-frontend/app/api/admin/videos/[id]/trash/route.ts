import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(_: Request, { params }: Params) {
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

  const now = new Date().toISOString();
  const { data, error } = await db
    .from("videos")
    .update({ deleted_at: now, updated_at: now })
    .eq("id", id)
    .eq("status", "published")
    .is("deleted_at", null)
    .select("id,title,deleted_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ error: "Published video not found or already in trash." }, { status: 404 });
  }

  await writeAdminLog({
    action: "video.trash",
    details: { id: data.id, title: data.title },
  });

  return NextResponse.json({ data, message: "Moved to trash." });
}
