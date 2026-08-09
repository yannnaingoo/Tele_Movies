import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { getUiSettings, saveUiSettings } from "@/lib/ui/loadSettings";
import {
  LAYOUT_STYLES,
  NAV_STYLES,
  UI_THEMES,
  isHexColor,
  normalizeUiSettings,
  packageForLayout,
} from "@/lib/ui/settings";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  theme: z.enum(UI_THEMES).optional(),
  layoutStyle: z.enum(LAYOUT_STYLES),
  navStyle: z.enum(NAV_STYLES).optional(),
  primaryColor: z.string().refine(isHexColor, "Use a hex color like #e50914"),
  backgroundColor: z.string().refine(isHexColor, "Use a hex color like #0f0f0f"),
  surfaceColor: z.string().refine(isHexColor, "Use a hex color like #1a1a1a"),
  textColor: z.string().refine(isHexColor, "Use a hex color like #ffffff"),
  mutedTextColor: z.string().refine(isHexColor, "Use a hex color like #a1a1aa"),
});

/** Public UI theme settings for frontend CSS variable injection. */
export async function GET() {
  try {
    const settings = await getUiSettings();
    return NextResponse.json(
      { data: settings },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
        },
      },
    );
  } catch (error) {
    logDataStoreError("api/settings/ui GET", error);
    return NextResponse.json(
      { error: formatDataStoreError(error) },
      { status: 503 },
    );
  }
}

/** Protected admin save for layout, nav, and colors. */
export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const pkg = packageForLayout(parsed.data.layoutStyle);
  const normalized = normalizeUiSettings({
    ...parsed.data,
    theme: parsed.data.theme ?? pkg.theme,
    navStyle: parsed.data.navStyle ?? pkg.navStyle,
  });

  try {
    const data = await saveUiSettings(normalized);
    await writeAdminLog({
      action: "ui_settings.update",
      details: data,
    });
    revalidatePath("/", "layout");
    revalidatePath("/videos");
    revalidatePath("/admin/appearance");
    return NextResponse.json({ data, saved: true });
  } catch (error) {
    logDataStoreError("api/settings/ui POST", error);
    return NextResponse.json(
      {
        error:
          formatDataStoreError(error) ||
          "Failed to save UI settings. Apply migrations 017_ui_settings.sql and 018_ui_layout_styles.sql.",
      },
      { status: 503 },
    );
  }
}
