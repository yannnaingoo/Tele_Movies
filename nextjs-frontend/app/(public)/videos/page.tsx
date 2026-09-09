import { BrowseByLayout } from "@/components/public/layouts/BrowseByLayout";
import { DatabaseErrorBanner } from "@/components/public/DatabaseErrorBanner";
import { hasSupabaseConfigAsync } from "@/lib/supabase/server";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";
import { getUiSettings } from "@/lib/ui/loadSettings";
import { listCategories, listCategoryVideoRows, listPublicVideos } from "@/lib/videos/queries";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function VideosPage({ searchParams }: { searchParams: SearchParams }) {
  if (!(await hasSupabaseConfigAsync())) {
    return (
      <main className="shell">
        <DatabaseErrorBanner message="Supabase is not configured on this Worker. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Cloudflare Worker Runtime Variables (and Build variables), then redeploy." />
      </main>
    );
  }

  const params = await searchParams;
  const category = first(params.category);
  const page = first(params.page);
  const q = first(params.q);
  const sort = first(params.sort) === "trending" ? "trending" : "latest";
  const ui = await getUiSettings();

  let categories: Awaited<ReturnType<typeof listCategories>> = [];
  let list: Awaited<ReturnType<typeof listPublicVideos>>;
  let categoryRows: Awaited<ReturnType<typeof listCategoryVideoRows>> = [];

  try {
    const pageSize = ui.layoutStyle === "minimal_compact" ? 20 : ui.layoutStyle === "netflix_slider" ? 18 : 24;
    const jobs: Promise<unknown>[] = [
      listCategories(),
      listPublicVideos({ category, page, q, sort, pageSize }),
    ];
    if (ui.layoutStyle === "netflix_slider" && !category && !q) {
      jobs.push(listCategoryVideoRows({ pageSize: 12, limitCategories: 8 }));
    }
    const results = await Promise.all(jobs);
    categories = results[0] as Awaited<ReturnType<typeof listCategories>>;
    list = results[1] as Awaited<ReturnType<typeof listPublicVideos>>;
    if (results[2]) categoryRows = results[2] as Awaited<ReturnType<typeof listCategoryVideoRows>>;
  } catch (error) {
    logDataStoreError("public/videos", error);
    return (
      <main className="shell space-y-4 !pt-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Browse videos</h1>
        <DatabaseErrorBanner message={formatDataStoreError(error)} />
      </main>
    );
  }

  const title =
    sort === "trending"
      ? "Trending"
      : category
        ? categories.find((c) => c.slug === category)?.name ?? category
        : q
          ? `Search: ${q}`
          : "Browse videos";

  return (
    <BrowseByLayout
      layoutStyle={ui.layoutStyle}
      title={title}
      total={list.total}
      page={list.page}
      totalPages={list.totalPages}
      videos={list.data}
      category={category}
      q={q}
      sort={sort}
      categories={categories}
      categoryRows={categoryRows}
    />
  );
}
