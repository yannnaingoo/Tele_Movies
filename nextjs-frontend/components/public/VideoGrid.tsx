import { GridVideoList } from "@/components/public/layouts/GridVideoList";
import { CompactVideoFeed } from "@/components/public/layouts/CompactVideoFeed";
import type { PublicVideo } from "@/lib/videos/public";
import type { UiTheme, LayoutStyle } from "@/lib/ui/settings";

/** @deprecated Prefer GridVideoList / CompactVideoFeed / HorizontalCategorySliders. */
export function VideoGrid({
  videos,
  theme,
  variant,
}: {
  videos: PublicVideo[];
  theme?: UiTheme | LayoutStyle;
  variant?: "grid" | "slider" | "list";
}) {
  const mode =
    variant ??
    (theme === "netflix" || theme === "netflix_slider"
      ? "slider"
      : theme === "minimal" || theme === "minimal_compact"
        ? "list"
        : "grid");

  if (mode === "list") return <CompactVideoFeed videos={videos} />;
  return <GridVideoList videos={videos} />;
}
