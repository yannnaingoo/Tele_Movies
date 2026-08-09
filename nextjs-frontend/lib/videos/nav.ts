import { createClient, hasSupabaseConfigAsync } from "@/lib/supabase/server";

export type NavLink = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  open_in_new_tab?: boolean;
  is_enabled?: boolean;
};

export const DEFAULT_NAV_LINKS: NavLink[] = [
  { id: "default-home", label: "Home", href: "/", sort_order: 10 },
  { id: "default-browse", label: "Browse", href: "/videos", sort_order: 20 },
  { id: "default-trending", label: "Trending", href: "/videos?sort=trending", sort_order: 30 },
  { id: "default-categories", label: "Categories", href: "/videos#categories", sort_order: 40 },
];

export async function listPublicNavLinks(): Promise<NavLink[]> {
  if (!(await hasSupabaseConfigAsync())) return DEFAULT_NAV_LINKS;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("nav_links")
      .select("id,label,href,sort_order,open_in_new_tab")
      .eq("is_enabled", true)
      .order("sort_order")
      .order("label");
    if (error || !data?.length) return DEFAULT_NAV_LINKS;
    return data as NavLink[];
  } catch {
    return DEFAULT_NAV_LINKS;
  }
}
