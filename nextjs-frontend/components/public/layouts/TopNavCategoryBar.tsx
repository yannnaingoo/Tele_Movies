"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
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

function isLinkActive(href: string, pathname: string, search: string): boolean {
  try {
    if (href.startsWith("http")) return false;
    const url = new URL(href, "http://local.invalid");
    if (url.pathname !== pathname) return false;
    if (url.search && url.search !== `?${search}` && url.search.slice(1) !== search) return false;
    return true;
  } catch {
    return href === pathname;
  }
}

/** Modern Grid: sticky top bar + horizontal scrollable category chips. */
export function TopNavCategoryBar({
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
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const chipsRef = useRef<HTMLDivElement>(null);
  const activeCategory = searchParams.get("category");
  const search = searchParams.toString();
  const sort = searchParams.get("sort");

  useEffect(() => {
    setQ(searchParams.get("q") ?? "");
    setOpen(false);
  }, [pathname, searchParams]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    router.push(
      buildVideosHref({
        q: q.trim() || null,
        category: activeCategory,
        sort,
        page: 1,
      }),
    );
    setOpen(false);
  }

  return (
    <header className="theme-nav sticky top-0 z-40">
      <div className="shell flex items-center gap-3 py-3">
        <SiteBrand identity={brand} />

        <nav className="ml-1 hidden items-center gap-1 lg:flex">
          {links.map((link) => {
            const active = isLinkActive(link.href, pathname, search);
            return (
              <Link
                key={link.id}
                href={link.href}
                className={`rounded-lg px-2 py-1 text-sm font-medium transition ${active ? "theme-nav-link-active" : ""}`}
                style={active ? undefined : { color: "var(--color-muted)" }}
                target={link.open_in_new_tab ? "_blank" : undefined}
                rel={link.open_in_new_tab ? "noopener noreferrer" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <form onSubmit={onSearch} className="ml-auto hidden min-w-0 flex-1 max-w-md md:flex">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search videos…"
            className="w-full rounded-l-lg border px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
            style={{
              borderColor: "var(--color-border)",
              background: "var(--color-card-bg)",
              color: "var(--color-text)",
            }}
            aria-label="Search videos"
          />
          <button type="submit" className="theme-btn-primary rounded-r-lg px-3 py-2 text-sm">
            Search
          </button>
        </form>

        <button
          type="button"
          className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded border md:ml-0 lg:hidden"
          style={{ borderColor: "var(--color-border)" }}
          aria-expanded={open}
          aria-label="Toggle menu"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sr-only">Menu</span>
          <div className="space-y-1.5">
            <span className={`block h-0.5 w-5 ${open ? "translate-y-2 rotate-45" : ""}`} style={{ background: "var(--color-text)" }} />
            <span className={`block h-0.5 w-5 ${open ? "opacity-0" : ""}`} style={{ background: "var(--color-text)" }} />
            <span className={`block h-0.5 w-5 ${open ? "-translate-y-2 -rotate-45" : ""}`} style={{ background: "var(--color-text)" }} />
          </div>
        </button>
      </div>

      {categories.length > 0 && (
        <div
          ref={chipsRef}
          className="flex gap-2 overflow-x-auto px-4 pb-3 sm:px-[max(1rem,calc((100%-72rem)/2+1rem))]"
          style={{ scrollbarWidth: "thin" }}
        >
          <Link
            href={buildVideosHref({ q, sort, page: 1 })}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm whitespace-nowrap ${!activeCategory || pathname !== "/videos" ? "theme-btn-primary" : ""}`}
            style={
              !activeCategory || pathname !== "/videos"
                ? undefined
                : { background: "var(--color-card-bg)", color: "var(--color-muted)" }
            }
          >
            All
          </Link>
          {categories.map((cat) => {
            const active = pathname === "/videos" && activeCategory === cat.slug;
            return (
              <Link
                key={cat.id}
                href={buildVideosHref({ category: cat.slug, q, sort, page: 1 })}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm whitespace-nowrap ${active ? "theme-btn-primary" : ""}`}
                style={active ? undefined : { background: "var(--color-card-bg)", color: "var(--color-muted)" }}
              >
                {cat.name}
              </Link>
            );
          })}
        </div>
      )}

      {open && (
        <div
          className="border-t px-4 pb-4 lg:hidden"
          style={{
            borderColor: "color-mix(in srgb, var(--color-text) 10%, transparent)",
            background: "var(--color-bg)",
          }}
        >
          <form onSubmit={onSearch} className="mt-3 flex md:hidden">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search videos…"
              className="w-full rounded-l-lg border px-3 py-2 text-sm"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-card-bg)",
                color: "var(--color-text)",
              }}
            />
            <button type="submit" className="theme-btn-primary rounded-r-lg px-3 py-2 text-sm">
              Go
            </button>
          </form>
          <div className="mt-3 grid gap-1">
            {links.map((link) => (
              <Link
                key={link.id}
                href={link.href}
                className="rounded px-2 py-2 text-sm"
                style={{ color: "var(--color-text)" }}
                onClick={() => setOpen(false)}
                target={link.open_in_new_tab ? "_blank" : undefined}
                rel={link.open_in_new_tab ? "noopener noreferrer" : undefined}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
