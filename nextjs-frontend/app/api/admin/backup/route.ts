import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import {
  BACKUP_SECTIONS,
  buildBackupPayload,
  importBackupPayload,
} from "@/lib/admin/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/backup?sections=a,b,c&download=1 */
export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sectionsParam = request.nextUrl.searchParams.get("sections");
  const sections = sectionsParam
    ? sectionsParam.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  const download = request.nextUrl.searchParams.get("download") === "1";

  try {
    const payload = await buildBackupPayload(sections);
    await writeAdminLog({
      action: "backup.export",
      details: {
        sections: Object.keys(payload.sections),
        exportedAt: payload.exportedAt,
      },
    });

    if (download) {
      const stamp = payload.exportedAt.slice(0, 19).replace(/[:T]/g, "-");
      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="mmtele-backup-${stamp}.json"`,
          "cache-control": "no-store",
        },
      });
    }

    return NextResponse.json({
      availableSections: BACKUP_SECTIONS,
      payload,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Export failed." },
      { status: 500 },
    );
  }
}

const importSchema = z.object({
  payload: z.unknown(),
  sections: z.array(z.string()).optional(),
});

/** POST /api/admin/backup — import selected sections from a backup payload */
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

  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide payload JSON." }, { status: 400 });
  }

  try {
    const result = await importBackupPayload(parsed.data.payload, parsed.data.sections);
    await writeAdminLog({
      action: "backup.import",
      details: {
        imported: result.imported,
        warnings: result.warnings,
      },
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Import failed." },
      { status: 400 },
    );
  }
}
