"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import type { NavLink } from "@/lib/videos/nav";
import type { Category } from "@/lib/videos/public";
import { buildVideosHref } from "@/lib/videos/public";
import type { SiteIdentity } from "@/lib/ui/siteIdentity";
import { DEFAULT_SITE_IDENTITY } from "@/lib/ui/siteIdentity";
import { SiteBrand } from "@/components/public/SiteBrand";

type Props = {
  siteName?: string;
  identity?: SiteIdentity | null;
  links?: NavLink[];
  categories?: Category[];
};

/** Minimal compact: left vertical sidebar with category list. */
export function SidebarNav({
  siteName,
  identity,
  links = [],
  categories = [],
}: Props) {
  const brand =
    identity ??
    (siteName ? { ...DEFAULT_SITE_IDENTITY, siteName } : DEFAULT_SITE_IDENTITY);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeCategory = searchParams.get("category");
  const sort = searchParams.get("sort");

  useEffect(() => {
    setQ(searchParams.get("q") ?? "");
    setMobileOpen(false);
  }, [pathname, searchParams]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    router.push(buildVideosHref({ q: q.trim() || null, category: activeCategory, sort, page: 1 }));
  }

  const nav = (
    <div className="flex h-full flex-col">
      <div className="border-b px-4 py-4" style={{ borderColor: "var(--color-border)" }}>
        <SiteBrand identity={brand} size="compact" />
      </div>

      <form onSubmit={onSearch} className="border-b p-3" style={{ borderColor: "var(--color-border)" }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search feed…"
          className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
          style={{
            borderColor: "var(--color-border)",
            background: "var(--color-bg)",
            color: "var(--color-text)",
          }}
        />
      </form>

      <nav className="flex-1 overflow-y-auto p-2">
        <p className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--color-muted)" }}>
          Menu
        </p>
        {links.map((link) => {
          const active =
            link.href === "/"
              ? pathname === "/"
              : pathname === link.href || pathname.startsWith(link.href.split("?")[0] + "/");
          return (
            <Link
              key={link.id}
              href={link.href}
              className={`mb-0.5 block rounded-lg px-3 py-2 text-sm font-medium ${active ? "theme-nav-link-active" : ""}`}
              style={active ? undefined : { color: "var(--color-muted)" }}
              target={link.open_in_new_tab ? "_blank" : undefined}
              rel={link.open_in_new_tab ? "noopener noreferrer" : undefined}
              onClick={() => setMobileOpen(false)}
            >
              {link.label}
            </Link>
          );
        })}

        {categories.length > 0 && (
          <>
            <p
              className="mt-4 px-2 py-2 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--color-muted)" }}
            >
              Categories
            </p>
            <Link
              href="/videos"
              className={`mb-0.5 block rounded-lg px-3 py-2 text-sm ${pathname === "/videos" && !activeCategory ? "theme-nav-link-active" : ""}`}
              style={
                pathname === "/videos" && !activeCategory ? undefined : { color: "var(--color-muted)" }
              }
              onClick={() => setMobileOpen(false)}
            >
              All
            </Link>
            {categories.map((cat) => {
              const active = pathname === "/videos" && activeCategory === cat.slug;
              return (
                <Link
                  key={cat.id}
                  href={buildVideosHref({ category: cat.slug, page: 1 })}
                  className={`mb-0.5 block rounded-lg px-3 py-2 text-sm ${active ? "theme-nav-link-active" : ""}`}
                  style={active ? undefined : { color: "var(--color-muted)" }}
                  onClick={() => setMobileOpen(false)}
                >
                  {cat.name}
                </Link>
              );
            })}
          </>
        )}
      </nav>
    </div>
  );

  return (
    <>
      <aside
        className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r lg:block"
        style={{
          borderColor: "var(--color-border)",
          background: "color-mix(in srgb, var(--color-card-bg) 92%, transparent)",
        }}
      >
        {nav}
      </aside>

      <div
        className="sticky top-0 z-40 flex items-center gap-3 border-b px-4 py-3 lg:hidden"
        style={{
          borderColor: "var(--color-border)",
          background: "color-mix(in srgb, var(--color-bg) 92%, transparent)",
          backdropFilter: "blur(10px)",
        }}
      >
        <button
          type="button"
          className="rounded border px-3 py-1.5 text-sm"
          style={{ borderColor: "var(--color-border)", color: "var(--color-text)" }}
          onClick={() => setMobileOpen(true)}
        >
          Menu
        </button>
        <SiteBrand identity={brand} size="compact" />
      </div>

      {mobileOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/60 lg:hidden"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className="fixed inset-y-0 left-0 z-50 w-72 border-r lg:hidden"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-card-bg)",
            }}
          >
            {nav}
          </aside>
        </>
      )}
    </>
  );
}
