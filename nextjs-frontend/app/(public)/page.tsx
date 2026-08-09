import { HomeByLayout } from "@/components/public/layouts/HomeByLayout";
import { DatabaseErrorBanner } from "@/components/public/DatabaseErrorBanner";
import { hasSupabaseConfigAsync } from "@/lib/supabase/server";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";
import { getUiSettings } from "@/lib/ui/loadSettings";
import { listCategoryVideoRows, listPublicVideos } from "@/lib/videos/queries";

export default async function Home() {
  if (!(await hasSupabaseConfigAsync())) {
    return (
      <main className="shell">
        <DatabaseErrorBanner message="Supabase is not configured on this Worker. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Cloudflare Worker Runtime Variables (and Build variables), then redeploy." />
      </main>
    );
  }

  const ui = await getUiSettings();
  const pageSize =
    ui.layoutStyle === "netflix_slider"
      ? 12
      : ui.layoutStyle === "compact_grid" || ui.layoutStyle === "card_feed"
        ? 24
        : ui.layoutStyle === "minimal_compact"
          ? 12
          : 18;

  let latest: Awaited<ReturnType<typeof listPublicVideos>> | null = null;
  let trending: Awaited<ReturnType<typeof listPublicVideos>> | null = null;
  let categoryRows: Awaited<ReturnType<typeof listCategoryVideoRows>> = [];
  let loadError: string | null = null;

  try {
    const jobs: Promise<unknown>[] = [
      listPublicVideos({ page: 1, pageSize, sort: "latest" }),
      listPublicVideos({ page: 1, pageSize, sort: "trending" }),
    ];
    if (ui.layoutStyle === "netflix_slider") {
      jobs.push(listCategoryVideoRows({ pageSize: 12, limitCategories: 8 }));
    }

    const results = await Promise.all(jobs);
    latest = results[0] as Awaited<ReturnType<typeof listPublicVideos>>;
    trending = results[1] as Awaited<ReturnType<typeof listPublicVideos>>;
    if (ui.layoutStyle === "netflix_slider") {
      categoryRows = results[2] as Awaited<ReturnType<typeof listCategoryVideoRows>>;
    }
  } catch (error) {
    logDataStoreError("public/home", error);
    loadError = formatDataStoreError(error);
  }

  if (loadError) {
    return (
      <main className="shell space-y-4 !pt-6">
        <DatabaseErrorBanner message={loadError} />
      </main>
    );
  }

  return (
    <HomeByLayout
      layoutStyle={ui.layoutStyle}
      latest={latest?.data ?? []}
      trending={trending?.data ?? []}
      categoryRows={categoryRows}
      latestHasMore={Boolean(latest && latest.page < latest.totalPages)}
    />
  );
}
