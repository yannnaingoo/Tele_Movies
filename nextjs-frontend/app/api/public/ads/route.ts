import { NextRequest, NextResponse } from "next/server";
import { loadEnabledAds } from "@/lib/ads/loadAds";
import { placements } from "@/lib/validation/ads";

const ALLOWED = new Set<string>(placements);

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("placements") ?? "social_bar,popunder";
  const requested = raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => ALLOWED.has(value));
  const hostname =
    req.nextUrl.searchParams.get("host") ||
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host") ||
    null;

  const ads = await loadEnabledAds({
    hostname,
    placements: requested.length ? requested : ["social_bar", "popunder"],
  });

  return NextResponse.json({ ads });
}
