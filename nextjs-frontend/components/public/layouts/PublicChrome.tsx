import { Suspense, type ReactNode } from "react";
import type { NavStyle } from "@/lib/ui/settings";
import type { SiteIdentity } from "@/lib/ui/siteIdentity";
import { DEFAULT_SITE_IDENTITY } from "@/lib/ui/siteIdentity";
import type { NavLink } from "@/lib/videos/nav";
import type { Category } from "@/lib/videos/public";
import { SimplifiedTopNav } from "@/components/public/layouts/SimplifiedTopNav";

type Props = {
  navStyle: NavStyle;
  identity?: SiteIdentity | null;
  siteName?: string;
  links: NavLink[];
  categories: Category[];
  children: ReactNode;
};

function NavFallback() {
  return <div className="theme-nav h-16" />;
}

/**
 * Public site chrome. All layout packages now use the simplified top nav +
 * category drawer (hamburger). Legacy navStyle values still resolve here.
 */
export function PublicChrome({
  identity,
  siteName,
  links,
  categories,
  children,
}: Props) {
  const brand =
    identity ??
    (siteName ? { ...DEFAULT_SITE_IDENTITY, siteName } : DEFAULT_SITE_IDENTITY);

  return (
    <>
      <Suspense fallback={<NavFallback />}>
        <SimplifiedTopNav identity={brand} links={links} categories={categories} />
      </Suspense>
      {children}
    </>
  );
}
