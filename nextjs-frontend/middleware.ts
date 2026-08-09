import { NextRequest, NextResponse } from "next/server";

function buildCsp(): string {
  const isDev = process.env.NODE_ENV !== "production";

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "https:",
    "blob:",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "img-src 'self' https: http: data: blob:",
    "media-src 'self' https: http: blob: data:",
    "frame-src 'self' https: http: blob:",
    "child-src 'self' https: http: blob:",
    `script-src ${scriptSrc}`,
    "connect-src 'self' https: http: ws: wss: blob:",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https:",
    "font-src 'self' https://fonts.gstatic.com data:",
  ].join("; ");
}

/** Public pages: CSP only. Age verification removed. */
export function middleware(_request: NextRequest) {
  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", buildCsp());
  return response;
}

export const config = {
  matcher: ["/", "/watch/:path*", "/videos", "/videos/:path*"],
};
