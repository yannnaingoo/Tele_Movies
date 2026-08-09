import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
});

/** Bulk-delete unpublished discoveries only (pending / draft). */
export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bulkDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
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

  const { ids } = parsed.data;
  const { data, error } = await db
    .from("videos")
    .delete()
    .in("id", ids)
    .in("status", ["pending", "draft"])
    .select("id");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    deleted: data?.length ?? 0,
    ids: (data ?? []).map((row) => row.id),
  });
}
