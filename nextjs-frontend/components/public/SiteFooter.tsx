import type { SiteIdentity } from "@/lib/ui/siteIdentity";
import { DEFAULT_SITE_IDENTITY } from "@/lib/ui/siteIdentity";
import { TelegramIconLink } from "@/components/public/TelegramCommunity";

type Props = {
  identity?: SiteIdentity | null;
  siteName?: string;
};

export function SiteFooter({ identity, siteName }: Props) {
  const brand =
    identity ??
    (siteName ? { ...DEFAULT_SITE_IDENTITY, siteName } : DEFAULT_SITE_IDENTITY);
  const year = new Date().getFullYear();

  return (
    <footer
      className="mt-auto border-t pb-24 md:pb-0"
      style={{
        borderColor: "var(--color-border)",
        background: "color-mix(in srgb, var(--color-card-bg) 88%, transparent)",
      }}
    >
      <div className="shell flex flex-col items-center justify-between gap-4 !py-8 sm:flex-row">
        <p className="text-sm" style={{ color: "var(--color-muted)" }}>
          © {year} {brand.siteName}
        </p>
        <nav className="flex items-center gap-2" aria-label="Social links">
          <TelegramIconLink label="Join us on Telegram" />
        </nav>
      </div>
    </footer>
  );
}
