export const LOGO_TYPES = ["text", "image"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

export type SiteIdentity = {
  logoType: LogoType;
  siteName: string;
  logoImageUrl: string | null;
};

export const DEFAULT_SITE_IDENTITY: SiteIdentity = {
  logoType: "text",
  siteName: "Video Watch",
  logoImageUrl: null,
};

export function normalizeSiteIdentity(
  input: Partial<Record<string, unknown>> | null | undefined,
): SiteIdentity {
  const typeRaw = String(input?.logoType ?? input?.logo_type ?? DEFAULT_SITE_IDENTITY.logoType);
  const logoType = (LOGO_TYPES as readonly string[]).includes(typeRaw)
    ? (typeRaw as LogoType)
    : DEFAULT_SITE_IDENTITY.logoType;

  const siteName = String(input?.siteName ?? input?.site_name ?? DEFAULT_SITE_IDENTITY.siteName)
    .trim()
    .slice(0, 80);
  const rawUrl = input?.logoImageUrl ?? input?.logo_image_url;
  const logoImageUrl =
    rawUrl == null || String(rawUrl).trim() === "" ? null : String(rawUrl).trim().slice(0, 2000);

  return {
    logoType,
    siteName: siteName || DEFAULT_SITE_IDENTITY.siteName,
    logoImageUrl,
  };
}
