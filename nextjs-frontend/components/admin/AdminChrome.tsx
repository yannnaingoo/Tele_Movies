"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ExternalLink,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserRound,
  X,
} from "lucide-react";
import { ADMIN_NAV, AUTH_PATHS, getAdminNavItem } from "@/components/admin/nav";
import { AdminToaster } from "@/components/admin/AdminToaster";

type Me = { id: string; username: string; role: string } | null;

const COLLAPSE_KEY = "admin-sidebar-collapsed";

export function AdminChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/admin";
  const isAuth = AUTH_PATHS.has(pathname);

  if (isAuth) {
    return (
      <div className="admin-auth-root">
        <AdminToaster />
        {children}
      </div>
    );
  }

  return (
    <>
      <AdminToaster />
      <AdminShell pathname={pathname}>{children}</AdminShell>
    </>
  );
}

function AdminShell({ pathname, children }: { pathname: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [me, setMe] = useState<Me>(null);

  const current = getAdminNavItem(pathname);
  // Mobile drawer always shows labels even if desktop sidebar was collapsed.
  const showLabels = !collapsed || mobileOpen;

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/admin/auth/me");
        const data = await response.json();
        setMe(data.admin ?? null);
      } catch {
        setMe(null);
      }
    })();
  }, []);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function logout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    location.assign("/admin/login");
  }

  return (
    <div
      className={`admin-app ${collapsed && !mobileOpen ? "admin-app--truncated" : ""} ${
        mobileOpen ? "admin-app--drawer-open" : ""
      }`}
    >
      {mobileOpen && (
        <button
          type="button"
          className="admin-backdrop"
          aria-label="Close menu"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        id="admin-sidebar"
        className={`admin-sidebar ${mobileOpen ? "admin-sidebar--open" : ""}`}
        aria-hidden={mobileOpen ? undefined : undefined}
      >
        <div className="admin-sidebar__brand">
          <div className="admin-brand-mark" aria-hidden>
            MM
          </div>
          {showLabels && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-wide text-zinc-100">MMTele</p>
              <p className="truncate text-xs text-zinc-500">Admin Console</p>
            </div>
          )}
          <button
            type="button"
            className="admin-icon-btn ml-auto hidden lg:inline-flex"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button
            type="button"
            className="admin-icon-btn ml-auto lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="admin-sidebar__nav" aria-label="Admin">
          {ADMIN_NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`admin-nav-link ${active ? "admin-nav-link--active" : ""}`}
                title={!showLabels ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={18} strokeWidth={1.75} className="shrink-0" />
                {showLabels && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="admin-sidebar__footer">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="admin-nav-link"
            title={!showLabels ? "View site" : undefined}
          >
            <ExternalLink size={18} strokeWidth={1.75} className="shrink-0" />
            {showLabels && <span>View Site</span>}
          </a>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="admin-icon-btn lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              aria-controls="admin-sidebar"
              aria-expanded={mobileOpen}
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <div className="admin-breadcrumb">
                <span>Admin</span>
                {current && (
                  <>
                    <span className="text-zinc-600">/</span>
                    <span className="truncate text-zinc-300">{current.label}</span>
                  </>
                )}
              </div>
              <h1 className="truncate text-base font-semibold tracking-tight text-zinc-50 sm:text-xl">
                {current?.label ?? "Dashboard"}
              </h1>
            </div>
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              className="admin-profile-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
            >
              <span className="admin-avatar">
                <UserRound size={16} />
              </span>
              <span className="hidden min-w-0 text-left sm:block">
                <span className="block truncate text-sm font-medium text-zinc-100">
                  {me?.username ?? "Admin"}
                </span>
                <span className="block truncate text-xs capitalize text-zinc-500">
                  {me?.role ?? "signed in"}
                </span>
              </span>
              <ChevronDown
                size={16}
                className={`text-zinc-500 transition ${menuOpen ? "rotate-180" : ""}`}
              />
            </button>

            {menuOpen && (
              <>
                <button
                  type="button"
                  className="fixed inset-0 z-40 cursor-default"
                  aria-label="Close profile menu"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="admin-dropdown">
                  <div className="border-b border-zinc-800 px-3 py-2">
                    <p className="text-sm font-medium text-zinc-100">{me?.username ?? "Admin"}</p>
                    <p className="text-xs capitalize text-zinc-500">{me?.role ?? "admin"}</p>
                  </div>
                  <a
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="admin-dropdown__item"
                  >
                    <ExternalLink size={16} />
                    View site
                  </a>
                  <button
                    type="button"
                    className="admin-dropdown__item text-rose-300"
                    onClick={() => void logout()}
                  >
                    <LogOut size={16} />
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <div className="admin-content">{children}</div>
      </div>
    </div>
  );
}
