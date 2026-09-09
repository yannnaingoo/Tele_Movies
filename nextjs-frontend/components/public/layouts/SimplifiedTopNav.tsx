"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Menu, Search, X } from "lucide-react";
import type { NavLink } from "@/lib/videos/nav";
import type { Category } from "@/lib/videos/public";
import { buildVideosHref } from "@/lib/videos/public";
import type { SiteIdentity } from "@/lib/ui/siteIdentity";
import { DEFAULT_SITE_IDENTITY } from "@/lib/ui/siteIdentity";
import { SiteBrand } from "@/components/public/SiteBrand";
import { TelegramIconLink } from "@/components/public/TelegramCommunity";

type Props = {
  identity?: SiteIdentity | null;
  siteName?: string;
  links?: NavLink[];
  categories?: Category[];
};

/**
 * Simplified top chrome: Logo · Home · Search · Hamburger drawer (categories + links).
 */
export function SimplifiedTopNav({
  identity,
  siteName,
  links = [],
  categories = [],
}: Props) {
  const brand =
    identity ??
    (siteName ? { ...DEFAULT_SITE_IDENTITY, siteName } : DEFAULT_SITE_IDENTITY);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const activeCategory = searchParams.get("category");

  useEffect(() => {
    setQ(searchParams.get("q") ?? "");
    setDrawerOpen(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    router.push(
      buildVideosHref({
        q: q.trim() || null,
        category: activeCategory,
        sort: searchParams.get("sort"),
        page: 1,
      }),
    );
  }

  const homeActive = pathname === "/";

  return (
    <>
      <header className="theme-nav sticky top-0 z-40">
        <div className="shell flex items-center gap-3 py-3 !max-w-7xl">
          <SiteBrand identity={brand} />

          <Link
            href="/"
            className={`hidden rounded-lg px-2.5 py-1.5 text-sm font-medium transition sm:inline-flex ${
              homeActive ? "theme-nav-link-active" : ""
            }`}
            style={homeActive ? undefined : { color: "var(--color-muted)" }}
          >
            Home
          </Link>

          <form onSubmit={onSearch} className="ml-auto flex min-w-0 flex-1 max-w-md items-center">
            <div className="relative w-full">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--color-muted)" }}
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search videos…"
                className="w-full rounded-full border py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--color-primary)]"
                style={{
                  borderColor: "var(--color-border)",
                  background: "var(--color-card-bg)",
                  color: "var(--color-text)",
                }}
                aria-label="Search videos"
              />
            </div>
          </form>

          <TelegramIconLink label="Join Telegram Channel" />

          <button
            type="button"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-800/80"
            style={{ borderColor: "var(--color-border)", color: "var(--color-text)" }}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-50 bg-black/55 backdrop-blur-sm transition-opacity duration-300 ${
          drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden={!drawerOpen}
      />

      {/* Drawer */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 flex w-[min(20rem,88vw)] flex-col border-l shadow-2xl transition-transform duration-300 ease-out ${
          drawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
        style={{
          borderColor: "var(--color-border)",
          background: "color-mix(in srgb, var(--color-card-bg) 96%, black)",
        }}
        aria-hidden={!drawerOpen}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-4"
          style={{ borderColor: "var(--color-border)" }}
        >
          <p className="text-sm font-semibold" style={{ color: "var(--color-text)" }}>
            Menu
          </p>
          <button
            type="button"
            className="rounded-xl border border-slate-800/80 p-2"
            style={{ borderColor: "var(--color-border)", color: "var(--color-text)" }}
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <Link
            href="/"
            className={`mb-1 block rounded-lg px-3 py-2.5 text-sm font-medium ${homeActive ? "theme-nav-link-active" : ""}`}
            style={homeActive ? undefined : { color: "var(--color-text)" }}
            onClick={() => setDrawerOpen(false)}
          >
            Home
          </Link>

          {links
            .filter((link) => {
              try {
                const url = new URL(link.href, "http://local.invalid");
                return url.pathname !== "/";
              } catch {
                return link.href !== "/";
              }
            })
            .map((link) => (
              <Link
                key={link.id}
                href={link.href}
                className="mb-1 block rounded-lg px-3 py-2.5 text-sm"
                style={{ color: "var(--color-muted)" }}
                target={link.open_in_new_tab ? "_blank" : undefined}
                rel={link.open_in_new_tab ? "noopener noreferrer" : undefined}
                onClick={() => setDrawerOpen(false)}
              >
                {link.label}
              </Link>
            ))}

          {categories.length > 0 && (
            <>
              <p
                className="mb-2 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--color-muted)" }}
              >
                Categories
              </p>
              <Link
                href="/videos"
                className={`mb-1 block rounded-lg px-3 py-2 text-sm ${
                  pathname === "/videos" && !activeCategory ? "theme-nav-link-active" : ""
                }`}
                style={
                  pathname === "/videos" && !activeCategory
                    ? undefined
                    : { color: "var(--color-muted)" }
                }
                onClick={() => setDrawerOpen(false)}
              >
                All videos
              </Link>
              {categories.map((cat) => {
                const active = pathname === "/videos" && activeCategory === cat.slug;
                return (
                  <Link
                    key={cat.id}
                    href={buildVideosHref({ category: cat.slug, page: 1 })}
                    className={`mb-1 block rounded-lg px-3 py-2 text-sm ${active ? "theme-nav-link-active" : ""}`}
                    style={active ? undefined : { color: "var(--color-muted)" }}
                    onClick={() => setDrawerOpen(false)}
                  >
                    <span>{cat.name}</span>
                    {typeof cat.video_count === "number" ? (
                      <span className="ml-1 opacity-60">({cat.video_count})</span>
                    ) : null}
                  </Link>
                );
              })}
            </>
          )}
        </nav>
      </aside>
    </>
  );
}
