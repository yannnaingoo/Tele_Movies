import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { AdInserter } from "@/components/ads/AdInserter";
import { ViewTracker } from "@/components/video/ViewTracker";
import { GridVideoList } from "@/components/public/layouts/GridVideoList";
import { WatchActionRow } from "@/components/public/WatchActionRow";
import { loadEnabledAds } from "@/lib/ads/loadAds";
import { getRequestHostname } from "@/lib/ads/requestHost";
import { resolveSmartlinkConfig } from "@/lib/ads/smartlink";
import { listRelatedVideos } from "@/lib/videos/queries";

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const hostname = await getRequestHostname();
  const [{ data: video }, ads, related] = await Promise.all([
    supabase
      .from("videos")
      .select("*")
      .eq("id", id)
      .eq("status", "published")
      .is("deleted_at", null)
      .eq("is_active", true)
      .maybeSingle(),
    loadEnabledAds({
      hostname,
      placements: ["above_player", "below_player", "sidebar", "smartlink"],
    }),
    listRelatedVideos(id, 12).catch(() => []),
  ]);

  if (!video) notFound();

  const smartlink = resolveSmartlinkConfig(ads);

  return (
    <main className="shell space-y-8">
      <ViewTracker id={id} />
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <article className="space-y-5">
          <AdInserter placement="above_player" ads={ads} />
          <VideoPlayer
            videoId={video.id}
            title={video.title}
            streamUrl={video.stream_url}
            embedUrl={video.embed_url}
            sourceUrl={video.source_url}
            smartlinkUrl={smartlink?.url}
            smartlinkClickThreshold={smartlink?.clickThreshold}
          />
          <h1 className="text-2xl font-semibold tracking-tight">{video.title}</h1>
          <WatchActionRow hostname={hostname} fallbackUrl={smartlink?.url} />
          <AdInserter placement="below_player" ads={ads} />
        </article>
        <aside className="space-y-4">
          <AdInserter placement="sidebar" ads={ads} />
          {/* smartlink is handled as an invisible player overlay — never render as text */}
        </aside>
      </div>

      {related.length > 0 && (
        <section className="space-y-3" aria-labelledby="more-like-this">
          <h2 id="more-like-this" className="text-lg font-semibold tracking-tight" style={{ color: "var(--color-text)" }}>
            More like this
          </h2>
          <GridVideoList
            videos={related}
            className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4"
          />
        </section>
      )}
    </main>
  );
}
