import {
  Clapperboard,
  Trash2,
  Tags,
  Menu,
  Users,
  Compass,
  Radar,
  Megaphone,
  ScrollText,
  Send,
  Palette,
  BadgeCheck,
  Type,
  Link2Off,
  Archive,
  type LucideIcon,
} from "lucide-react";

export type AdminNavItem = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const ADMIN_NAV: AdminNavItem[] = [
  {
    href: "/admin/videos",
    label: "Videos",
    description: "Publish and manage videos",
    icon: Clapperboard,
  },
  {
    href: "/admin/trash",
    label: "Trash",
    description: "Restore or permanently delete",
    icon: Trash2,
  },
  {
    href: "/admin/link-health",
    label: "Link Health",
    description: "Broken-link auto-actions",
    icon: Link2Off,
  },
  {
    href: "/admin/categories",
    label: "Categories",
    description: "Public filter categories",
    icon: Tags,
  },
  {
    href: "/admin/navigation",
    label: "Navigation",
    description: "Public header links",
    icon: Menu,
  },
  {
    href: "/admin/discover",
    label: "Discover",
    description: "Review scraper discoveries",
    icon: Compass,
  },
  {
    href: "/admin/sources",
    label: "Sources",
    description: "Scraper source configs",
    icon: Radar,
  },
  {
    href: "/admin/telegram",
    label: "Telegram",
    description: "Channels and daily auto-poster",
    icon: Send,
  },
  {
    href: "/admin/titles",
    label: "Telegram Titles",
    description: "Caption title pool for auto-posts",
    icon: Type,
  },
  {
    href: "/admin/ads",
    label: "Ads",
    description: "Ad placements and snippets",
    icon: Megaphone,
  },
  {
    href: "/admin/appearance",
    label: "Appearance / UI Settings",
    description: "Theme templates and brand colors",
    icon: Palette,
  },
  {
    href: "/admin/settings/site",
    label: "Site Identity",
    description: "Logo image or text brand name",
    icon: BadgeCheck,
  },
  {
    href: "/admin/admins",
    label: "Admins",
    description: "Admin accounts and roles",
    icon: Users,
  },
  {
    href: "/admin/logs",
    label: "Activity Log",
    description: "Admin audit trail",
    icon: ScrollText,
  },
  {
    href: "/admin/backup",
    label: "Backup / Export",
    description: "Export & import config JSON",
    icon: Archive,
  },
];

export const AUTH_PATHS = new Set([
  "/admin/login",
  "/admin/forgot-password",
  "/admin/reset-password",
]);

export function getAdminNavItem(pathname: string): AdminNavItem | undefined {
  return ADMIN_NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}
