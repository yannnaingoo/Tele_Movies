import { createClient, createAdminDataClient, hasSupabaseConfigAsync } from "@/lib/supabase/server";
import {
  DEFAULT_SITE_IDENTITY,
  normalizeSiteIdentity,
  type SiteIdentity,
} from "@/lib/ui/siteIdentity";

const SELECT_COLUMNS = "logo_type,site_name,logo_image_url";

export async function getSiteIdentity(): Promise<SiteIdentity> {
  if (!(await hasSupabaseConfigAsync())) return DEFAULT_SITE_IDENTITY;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("site_identity")
      .select(SELECT_COLUMNS)
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) return DEFAULT_SITE_IDENTITY;
    return normalizeSiteIdentity(data);
  } catch {
    return DEFAULT_SITE_IDENTITY;
  }
}

export async function saveSiteIdentity(identity: SiteIdentity): Promise<SiteIdentity> {
  const db = await createAdminDataClient();
  const payload = {
    id: 1,
    logo_type: identity.logoType,
    site_name: identity.siteName,
    logo_image_url: identity.logoImageUrl,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from("site_identity")
    .upsert(payload, { onConflict: "id" })
    .select(SELECT_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return normalizeSiteIdentity(data);
}
