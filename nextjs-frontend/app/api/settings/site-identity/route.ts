import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { getSiteIdentity, saveSiteIdentity } from "@/lib/ui/loadSiteIdentity";
import { LOGO_TYPES, normalizeSiteIdentity } from "@/lib/ui/siteIdentity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  logoType: z.enum(LOGO_TYPES),
  siteName: z.string().trim().min(1).max(80),
  logoImageUrl: z.string().trim().max(2000).nullable().optional(),
});

/** Public site identity for header logo rendering. */
export async function GET() {
  try {
    const data = await getSiteIdentity();
    return NextResponse.json(
      { data },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
        },
      },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load site identity." },
      { status: 500 },
    );
  }
}

/** Admin save for logo type, site name, and image URL. */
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

  const logoImageUrl =
    parsed.data.logoImageUrl === undefined
      ? (await getSiteIdentity()).logoImageUrl
      : parsed.data.logoImageUrl || null;

  if (parsed.data.logoType === "image" && !logoImageUrl) {
    return NextResponse.json(
      { error: "Upload a logo image before selecting Image Logo." },
      { status: 400 },
    );
  }

  try {
    const data = await saveSiteIdentity(
      normalizeSiteIdentity({
        logoType: parsed.data.logoType,
        siteName: parsed.data.siteName,
        logoImageUrl,
      }),
    );
    await writeAdminLog({
      action: "site_identity.update",
      details: data,
    });
    revalidatePath("/", "layout");
    revalidatePath("/admin/settings/site");
    return NextResponse.json({ data, saved: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save site identity. Apply migration 020_site_identity.sql.",
      },
      { status: 400 },
    );
  }
}
