import { NextRequest, NextResponse } from "next/server";

/** @deprecated Prefer /api/proxy-image?url=... — kept so old thumbnail URLs still work. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("u") ?? request.nextUrl.searchParams.get("url");
  const target = new URL("/api/proxy-image", request.nextUrl.origin);
  if (url) target.searchParams.set("url", url);
  return NextResponse.redirect(target, 307);
}
