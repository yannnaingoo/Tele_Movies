import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { AdInserter } from "@/components/ads/AdInserter";
import { ViewTracker } from "@/components/video/ViewTracker";
import { GridVideoList } from "@/components/public/layouts/GridVideoList";
import { resolveSmartlinkConfig } from "@/lib/ads/smartlink";
import { listRelatedVideos } from "@/lib/videos/queries";

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: video }, adsResult, related] = await Promise.all([
    supabase
      .from("videos")
      .select("*")
      .eq("id", id)
      .eq("status", "published")
      .is("deleted_at", null)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("ad_slots")
      .select("id,placement,code,display_order,click_threshold")
      .eq("enabled", true)
      .in("placement", ["above_player", "below_player", "sidebar", "smartlink"]),
    listRelatedVideos(id, 12).catch(() => []),
  ]);

  // Fallback if migration 022 is not applied yet (missing click_threshold).
  let ads = adsResult.data;
  if (adsResult.error && /click_threshold/i.test(adsResult.error.message)) {
    const fallback = await supabase
      .from("ad_slots")
      .select("id,placement,code,display_order")
      .eq("enabled", true)
      .in("placement", ["above_player", "below_player", "sidebar", "smartlink"]);
    ads = (fallback.data ?? []).map((row) => ({ ...row, click_threshold: 3 }));
  }

  if (!video) notFound();

  const smartlink = resolveSmartlinkConfig(ads ?? []);

  return (
    <main className="shell space-y-8">
      <ViewTracker id={id} />
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <article className="space-y-5">
          <AdInserter placement="above_player" ads={ads ?? []} />
          <VideoPlayer
            videoId={video.id}
            title={video.title}
            streamUrl={video.stream_url}
            embedUrl={video.embed_url}
            sourceUrl={video.source_url}
            smartlinkUrl={smartlink?.url}
            smartlinkClickThreshold={smartlink?.clickThreshold}
          />
          <h1 className="text-2xl font-bold">{video.title}</h1>
          <AdInserter placement="below_player" ads={ads ?? []} />
        </article>
        <aside className="space-y-4">
          <AdInserter placement="sidebar" ads={ads ?? []} />
          {/* smartlink is handled as an invisible player overlay — never render as text */}
        </aside>
      </div>

      {related.length > 0 && (
        <section className="space-y-3" aria-labelledby="more-like-this">
          <h2 id="more-like-this" className="text-lg font-semibold" style={{ color: "var(--color-text)" }}>
            More like this
          </h2>
          <GridVideoList videos={related} />
        </section>
      )}
    </main>
  );
}
