import { NextRequest, NextResponse } from "next/server";

import {
  BROWSER_UA,
  isPrivateHost,
  refererForMedia,
} from "@/lib/media/referer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url") ?? request.nextUrl.searchParams.get("u");
  if (!raw) {
    return NextResponse.json({ error: "Missing url query parameter" }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  if (!["http:", "https:"].includes(target.protocol) || isPrivateHost(target.hostname)) {
    return NextResponse.json({ error: "URL not allowed" }, { status: 400 });
  }

  const referer = refererForMedia(target);

  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      redirect: "follow",
      // Avoid caching a Cloudflare 403 from an earlier failed attempt.
      cache: "no-store",
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        Referer: referer,
        Origin: new URL(referer).origin,
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: `Upstream returned ${upstream.status}` },
        { status: 502 },
      );
    }

    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.toLowerCase().startsWith("image/")) {
      return NextResponse.json({ error: "Remote URL did not return an image" }, { status: 502 });
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch image" },
      { status: 502 },
    );
  }
}
