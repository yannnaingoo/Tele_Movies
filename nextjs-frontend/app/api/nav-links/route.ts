import { NextResponse } from "next/server";
import { createClient, hasSupabaseConfigAsync } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await hasSupabaseConfigAsync())) {
    return NextResponse.json({ data: [] });
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("nav_links")
      .select("id,label,href,sort_order,open_in_new_tab")
      .eq("is_enabled", true)
      .order("sort_order")
      .order("label");

    if (error) {
      // Table may not be migrated yet — fall back to empty so Navbar can use defaults.
      return NextResponse.json({ data: [], error: error.message }, { status: 200 });
    }
    return NextResponse.json({ data: data ?? [] });
  } catch (error) {
    return NextResponse.json({
      data: [],
      error: error instanceof Error ? error.message : "Failed to load nav links",
    });
  }
}
