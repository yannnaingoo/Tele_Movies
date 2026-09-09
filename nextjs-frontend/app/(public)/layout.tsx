import { PublicChrome } from "@/components/public/layouts/PublicChrome";
import { getUiSettings } from "@/lib/ui/loadSettings";
import { getSiteIdentity } from "@/lib/ui/loadSiteIdentity";
import { listPublicNavLinks } from "@/lib/videos/nav";
import { listCategories } from "@/lib/videos/queries";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [links, categories, ui, identity] = await Promise.all([
    listPublicNavLinks(),
    listCategories().catch(() => []),
    getUiSettings(),
    getSiteIdentity(),
  ]);

  return (
    <div
      className="public-shell flex min-h-screen flex-col"
      data-layout={ui.layoutStyle}
      data-nav={ui.navStyle}
    >
      <PublicChrome
        navStyle={ui.navStyle}
        identity={identity}
        links={links}
        categories={categories}
      >
        {children}
      </PublicChrome>
    </div>
  );
}
