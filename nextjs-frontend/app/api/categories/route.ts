import { NextResponse } from "next/server";
import { listCategories } from "@/lib/videos/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listCategories();
    return NextResponse.json({ data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load categories";
    if (/categories|video_categories/i.test(message)) {
      return NextResponse.json(
        {
          data: [],
          error: message,
          hint: "Apply supabase/migrations/007_video_categories.sql",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: message, data: [] }, { status: 400 });
  }
}
