import Link from "next/link";
import type { SiteIdentity } from "@/lib/ui/siteIdentity";
import { DEFAULT_SITE_IDENTITY } from "@/lib/ui/siteIdentity";

type Props = {
  identity?: SiteIdentity | null;
  className?: string;
  /** Compact (mobile sidebar header) vs default. */
  size?: "default" | "compact";
};

/**
 * Dynamic brand mark for public headers: text logo or uploaded image.
 * Matches the existing “Video Watch” display styling for text mode.
 */
export function SiteBrand({ identity, className = "", size = "default" }: Props) {
  const brand = identity ?? DEFAULT_SITE_IDENTITY;
  const useImage = brand.logoType === "image" && Boolean(brand.logoImageUrl);

  if (useImage) {
    const heightClass = size === "compact" ? "h-8" : "h-9 sm:h-10";
    return (
      <Link href="/" className={`inline-flex shrink-0 items-center ${className}`} aria-label={brand.siteName}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={brand.logoImageUrl!}
          alt={brand.siteName}
          className={`${heightClass} w-auto max-w-[9.5rem] object-contain object-left sm:max-w-[12rem]`}
        />
      </Link>
    );
  }

  const textClass =
    size === "compact"
      ? "font-display text-lg font-semibold tracking-tight"
      : "font-display text-xl font-semibold tracking-tight sm:text-2xl";

  return (
    <Link
      href="/"
      className={`${textClass} shrink-0 ${className}`}
      style={{ color: "color-mix(in srgb, var(--color-primary) 35%, var(--color-text))" }}
    >
      {brand.siteName}
    </Link>
  );
}
