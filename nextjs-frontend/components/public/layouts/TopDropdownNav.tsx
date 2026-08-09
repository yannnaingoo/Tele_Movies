"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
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

/** Netflix style: sticky header with categories dropdown. */
export function TopDropdownNav({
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const activeCategory = searchParams.get("category");
  const sort = searchParams.get("sort");

  useEffect(() => {
    setQ(searchParams.get("q") ?? "");
    setMenuOpen(false);
    setCatsOpen(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!dropdownRef.current?.contains(e.target as Node)) setCatsOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    router.push(buildVideosHref({ q: q.trim() || null, category: activeCategory, sort, page: 1 }));
  }

  return (
    <header className="theme-nav sticky top-0 z-50">
      <div className="shell flex items-center gap-4 py-3 !max-w-[80rem]">
        <SiteBrand identity={brand} />

        <nav className="hidden items-center gap-3 md:flex">
          {links.map((link) => (
            <Link
              key={link.id}
              href={link.href}
              className="text-sm font-medium transition hover:opacity-100"
              style={{ color: "var(--color-text)", opacity: 0.85 }}
              target={link.open_in_new_tab ? "_blank" : undefined}
              rel={link.open_in_new_tab ? "noopener noreferrer" : undefined}
            >
              {link.label}
            </Link>
          ))}

          {categories.length > 0 && (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-sm font-medium"
                style={{ color: "var(--color-text)" }}
                onClick={() => setCatsOpen((v) => !v)}
                aria-expanded={catsOpen}
              >
                Categories
                <ChevronDown className={`h-4 w-4 transition ${catsOpen ? "rotate-180" : ""}`} />
              </button>
              {catsOpen && (
                <div
                  className="absolute left-0 top-full z-50 mt-2 max-h-80 w-56 overflow-y-auto rounded-lg border py-2 shadow-xl"
                  style={{
                    background: "var(--color-card-bg)",
                    borderColor: "var(--color-border)",
                  }}
                >
                  <Link
                    href="/videos"
                    className="block px-3 py-2 text-sm hover:bg-[var(--color-primary-soft)]"
                    style={{ color: "var(--color-text)" }}
                    onClick={() => setCatsOpen(false)}
                  >
                    All categories
                  </Link>
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      href={buildVideosHref({ category: cat.slug, page: 1 })}
                      className="block px-3 py-2 text-sm hover:bg-[var(--color-primary-soft)]"
                      style={{
                        color:
                          activeCategory === cat.slug ? "var(--color-primary)" : "var(--color-text)",
                      }}
                      onClick={() => setCatsOpen(false)}
                    >
                      {cat.name}
                      {typeof cat.video_count === "number" ? (
                        <span className="ml-1 opacity-60">({cat.video_count})</span>
                      ) : null}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </nav>

        <form onSubmit={onSearch} className="ml-auto hidden min-w-0 flex-1 max-w-sm sm:flex">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Titles, genres…"
            className="w-full rounded-l border px-3 py-2 text-sm outline-none"
            style={{
              borderColor: "var(--color-border)",
              background: "color-mix(in srgb, var(--color-card-bg) 80%, transparent)",
              color: "var(--color-text)",
            }}
          />
          <button type="submit" className="theme-btn-primary rounded-r px-3 py-2 text-sm">
            Search
          </button>
        </form>

        <button
          type="button"
          className="ml-auto rounded border px-3 py-2 text-sm md:hidden"
          style={{ borderColor: "var(--color-border)", color: "var(--color-text)" }}
          onClick={() => setMenuOpen((v) => !v)}
        >
          Menu
        </button>
      </div>

      {menuOpen && (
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
              placeholder="Search…"
              className="w-full rounded-l border px-3 py-2 text-sm"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-card-bg)",
                color: "var(--color-text)",
              }}
            />
            <button type="submit" className="theme-btn-primary rounded-r px-3 py-2 text-sm">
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
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <p className="mt-2 px-2 text-xs uppercase tracking-wide" style={{ color: "var(--color-muted)" }}>
              Categories
            </p>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={buildVideosHref({ category: cat.slug, page: 1 })}
                className="rounded px-2 py-2 text-sm"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
