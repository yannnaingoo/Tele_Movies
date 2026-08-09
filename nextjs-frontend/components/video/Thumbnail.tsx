"use client";

import { useMemo, useState } from "react";

const PLACEHOLDER =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="No thumbnail">
      <rect width="640" height="360" fill="#27272a"/>
      <circle cx="320" cy="168" r="42" fill="#3f3f46"/>
      <polygon points="308,146 348,168 308,190" fill="#a1a1aa"/>
      <text x="320" y="250" text-anchor="middle" fill="#71717a" font-family="system-ui,sans-serif" font-size="22">No thumbnail</text>
    </svg>`
  );

type Props = {
  src?: string | null;
  alt?: string;
  className?: string;
};

/** Rewrite a remote thumbnail URL through the hotlink-bypass proxy. */
export function proxyImageSrc(src?: string | null): string {
  if (!src) return PLACEHOLDER;
  if (src.startsWith("data:") || src.startsWith("/api/proxy-image")) return src;
  if (src.startsWith("/api/media/thumbnail")) {
    // Migrate old proxy query shape if anything still points there.
    try {
      const legacy = new URL(src, "http://localhost");
      const remote = legacy.searchParams.get("u") || legacy.searchParams.get("url");
      if (remote) return `/api/proxy-image?url=${encodeURIComponent(remote)}`;
    } catch {
      return PLACEHOLDER;
    }
  }
  try {
    const parsed = new URL(src);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `/api/proxy-image?url=${encodeURIComponent(src)}`;
    }
  } catch {
    return PLACEHOLDER;
  }
  return PLACEHOLDER;
}

export default function Thumbnail({
  src,
  alt = "",
  className = "aspect-video w-full rounded object-cover bg-zinc-800",
}: Props) {
  const [failed, setFailed] = useState(false);
  const resolved = useMemo(() => {
    if (!src || failed) return PLACEHOLDER;
    return proxyImageSrc(src);
  }, [src, failed]);

  return (
    <img
      className={className}
      src={resolved}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
