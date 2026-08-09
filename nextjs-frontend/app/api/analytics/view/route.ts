import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
export async function POST(request: NextRequest) { const { id } = await request.json().catch(() => ({})); if (typeof id !== "string") return NextResponse.json({ error: "Invalid video id" }, { status: 400 }); const supabase = await createClient(); const { error } = await supabase.rpc("bump_video_views", { video_id: id }); return NextResponse.json({ ok: !error }, { status: error ? 400 : 200 }); }
