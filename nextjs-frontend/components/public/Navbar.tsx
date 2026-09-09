"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import type { NavLink } from "@/lib/videos/nav";
import { buildVideosHref } from "@/lib/videos/public";
import type { SiteIdentity } from "@/lib/ui/siteIdentity";
import { DEFAULT_SITE_IDENTITY } from "@/lib/ui/siteIdentity";
import { SiteBrand } from "@/components/public/SiteBrand";

type Props = {
  siteName?: string;
  identity?: SiteIdentity | null;
  links?: NavLink[];
};

function isLinkActive(href: string, pathname: string, search: string, hash: string): boolean {
  try {
    if (href.startsWith("http")) return false;
    const url = new URL(href, "http://local.invalid");
    if (url.pathname !== pathname) return false;
    if (url.search && url.search !== `?${search}` && url.search.slice(1) !== search) return false;
    if (url.hash && url.hash !== hash) return false;
    // Exact home
    if (url.pathname === "/" && !url.search) return pathname === "/" && !search;
    return true;
  } catch {
    return href === pathname;
  }
}

export function Navbar({ siteName, identity, links = [] }: Props) {
  const brand =
    identity ??
    (siteName ? { ...DEFAULT_SITE_IDENTITY, siteName } : DEFAULT_SITE_IDENTITY);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [hash, setHash] = useState("");

  useEffect(() => {
    setQ(searchParams.get("q") ?? "");
    setOpen(false);
    setHash(typeof window !== "undefined" ? window.location.hash : "");
  }, [pathname, searchParams]);

  const activeCategory = searchParams.get("category");
  const search = searchParams.toString();

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const href = buildVideosHref({
      q: q.trim() || null,
      category: activeCategory,
      sort: searchParams.get("sort"),
      page: 1,
    });
    router.push(href);
    setOpen(false);
  }

  const linkClass = (active: boolean) =>
    `rounded-lg px-2 py-1 text-sm font-medium transition ${active ? "theme-nav-link-active" : ""}`;

  const inactiveLinkStyle = { color: "var(--color-muted)" } as const;

  return (
    <header className="theme-nav sticky top-0 z-40 backdrop-blur-md">
      <div className="shell flex items-center gap-3 py-3">
        <SiteBrand identity={brand} />

        <nav className="ml-2 hidden items-center gap-1 md:flex">
          {links.map((link) => {
            const active = isLinkActive(link.href, pathname, search, hash);
            return (
              <Link
                key={link.id}
                className={linkClass(active)}
                style={active ? undefined : inactiveLinkStyle}
                href={link.href}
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
          className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded border md:hidden"
          style={{ borderColor: "var(--color-border)" }}
          aria-expanded={open}
          aria-label="Toggle menu"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sr-only">Menu</span>
          <div className="space-y-1.5">
            <span
              className={`block h-0.5 w-5 transition ${open ? "translate-y-2 rotate-45" : ""}`}
              style={{ background: "var(--color-text)" }}
            />
            <span
              className={`block h-0.5 w-5 transition ${open ? "opacity-0" : ""}`}
              style={{ background: "var(--color-text)" }}
            />
            <span
              className={`block h-0.5 w-5 transition ${open ? "-translate-y-2 -rotate-45" : ""}`}
              style={{ background: "var(--color-text)" }}
            />
          </div>
        </button>
      </div>

      {open && (
        <div
          className="border-t px-4 pb-4 md:hidden"
          style={{
            borderColor: "color-mix(in srgb, var(--color-text) 10%, transparent)",
            background: "var(--color-bg)",
          }}
        >
          <form onSubmit={onSearch} className="mt-3 flex">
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
            {links.map((link) => {
              const active = isLinkActive(link.href, pathname, search, hash);
              return (
                <Link
                  key={link.id}
                  className={linkClass(active)}
                  style={active ? undefined : inactiveLinkStyle}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  target={link.open_in_new_tab ? "_blank" : undefined}
                  rel={link.open_in_new_tab ? "noopener noreferrer" : undefined}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
