import { NextRequest, NextResponse } from "next/server";

function buildCsp(): string {
  const isDev = process.env.NODE_ENV !== "production";

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "https:",
    "blob:",
    // Next.js Fast Refresh / webpack use eval() in development.
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "img-src 'self' https: http: data: blob:",
    // Direct MP4/HLS media + MSE blob URLs from hls.js
    "media-src 'self' https: http: blob: data:",
    // Embeds: YouTube, Ok.ru, Telegram, Doodstream, Streamtape, CDNs, etc.
    "frame-src 'self' https: http: blob:",
    "child-src 'self' https: http: blob:",
    `script-src ${scriptSrc}`,
    // HLS playlist/segment fetches + Supabase + local scraper
    "connect-src 'self' https: http: ws: wss: blob:",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https:",
    "font-src 'self' https://fonts.gstatic.com data:",
  ].join("; ");
}

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const needsAge =
    path === "/" || path.startsWith("/watch") || path.startsWith("/videos");

  if (needsAge && request.cookies.get("adult_consent")?.value !== "accepted") {
    return NextResponse.redirect(new URL("/age-check", request.url));
  }

  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", buildCsp());
  return response;
}

export const config = {
  matcher: ["/", "/watch/:path*", "/videos", "/videos/:path*"],
};
