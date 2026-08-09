import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { getSiteIdentity, saveSiteIdentity } from "@/lib/ui/loadSiteIdentity";
import { removeLocalLogoIfOwned, saveLogoUpload } from "@/lib/ui/logoUpload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin logo image upload → public/uploads/logos/... */
export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file field." }, { status: 400 });
  }

  try {
    const previous = await getSiteIdentity();
    const logoImageUrl = await saveLogoUpload(file);

    const data = await saveSiteIdentity({
      ...previous,
      logoType: previous.logoType === "text" ? previous.logoType : "image",
      logoImageUrl,
    });

    if (previous.logoImageUrl && previous.logoImageUrl !== logoImageUrl) {
      await removeLocalLogoIfOwned(previous.logoImageUrl);
    }

    await writeAdminLog({
      action: "site_identity.logo_upload",
      details: { logoImageUrl },
    });
    revalidatePath("/", "layout");
    return NextResponse.json({ data, logoImageUrl, uploaded: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Upload failed. Apply migration 020_site_identity.sql.",
      },
      { status: 400 },
    );
  }
}
