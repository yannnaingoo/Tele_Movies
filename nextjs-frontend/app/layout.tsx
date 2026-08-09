import "./globals.css";
import type { CSSProperties, ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { createClient, hasSupabaseConfigAsync } from "@/lib/supabase/server";
import { GlobalAdScripts } from "@/components/ads/AdProviderScript";
import { getUiSettings } from "@/lib/ui/loadSettings";
import { getSiteIdentity } from "@/lib/ui/loadSiteIdentity";
import { uiSettingsToCssVars } from "@/lib/ui/settings";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const identity = await getSiteIdentity();
  return {
    title: identity.siteName || "Video Watch",
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  let ads: { id: string; placement: string; code: string; display_order: number }[] = [];
  if (await hasSupabaseConfigAsync()) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("ad_slots")
      .select("id,placement,code,display_order")
      .in("placement", ["social_bar", "popunder"])
      .eq("enabled", true);
    ads = data ?? [];
  }

  const ui = await getUiSettings();
  const cssVars = uiSettingsToCssVars(ui) as CSSProperties;

  return (
    <html
      lang="en"
      data-theme={ui.theme}
      data-layout={ui.layoutStyle}
      data-nav={ui.navStyle}
      style={cssVars}
    >
      <body suppressHydrationWarning>
        {children}
        <GlobalAdScripts ads={ads} />
      </body>
    </html>
  );
}
