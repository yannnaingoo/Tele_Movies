import { createClient, createAdminDataClient, hasSupabaseConfigAsync } from "@/lib/supabase/server";
import { logDataStoreError } from "@/lib/supabase/errors";
import {
  DEFAULT_UI_SETTINGS,
  normalizeUiSettings,
  type UiSettings,
} from "@/lib/ui/settings";

const SELECT_COLUMNS =
  "theme,layout_style,nav_style,primary_color,background_color,surface_color,text_color,muted_text_color";

export async function getUiSettings(): Promise<UiSettings> {
  if (!(await hasSupabaseConfigAsync())) return DEFAULT_UI_SETTINGS;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("ui_settings")
      .select(SELECT_COLUMNS)
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) {
      if (error) {
        logDataStoreError("ui/getUiSettings", error);
      }
      // Fallback when migration 018 not applied yet (missing columns).
      const legacy = await supabase
        .from("ui_settings")
        .select("theme,primary_color,background_color,surface_color,text_color,muted_text_color")
        .eq("id", 1)
        .maybeSingle();
      if (legacy.error || !legacy.data) {
        if (legacy.error) logDataStoreError("ui/getUiSettings/legacy", legacy.error);
        return DEFAULT_UI_SETTINGS;
      }
      return normalizeUiSettings(legacy.data);
    }
    return normalizeUiSettings(data);
  } catch (error) {
    logDataStoreError("ui/getUiSettings", error);
    return DEFAULT_UI_SETTINGS;
  }
}

export async function saveUiSettings(settings: UiSettings): Promise<UiSettings> {
  const db = await createAdminDataClient();
  const payload = {
    id: 1,
    theme: settings.theme,
    layout_style: settings.layoutStyle,
    nav_style: settings.navStyle,
    primary_color: settings.primaryColor,
    background_color: settings.backgroundColor,
    surface_color: settings.surfaceColor,
    text_color: settings.textColor,
    muted_text_color: settings.mutedTextColor,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from("ui_settings")
    .upsert(payload, { onConflict: "id" })
    .select(SELECT_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return normalizeUiSettings(data);
}
