import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import {
  listBrokenLinkVideos,
  reactivateVideoLink,
  runBrokenLinkCheck,
} from "@/lib/videos/linkCheck";
import {
  loadLinkHealthSettings,
  saveLinkHealthSettings,
} from "@/lib/videos/linkHealthSettings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  action: z.enum(["disable", "unpublish", "flag_only"]).optional(),
  fail_threshold: z.number().int().min(1).max(10).optional(),
  batch_limit: z.number().int().min(1).max(100).optional(),
});

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [settings, broken] = await Promise.all([
      loadLinkHealthSettings(),
      listBrokenLinkVideos(60),
    ]);
    return NextResponse.json({
      settings: {
        enabled: settings.enabled,
        action: settings.action,
        fail_threshold: settings.failThreshold,
        batch_limit: settings.batchLimit,
        updated_at: settings.updatedAt,
      },
      broken,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load link health." },
      { status: 503 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid link health settings." }, { status: 400 });
  }

  try {
    const settings = await saveLinkHealthSettings({
      enabled: parsed.data.enabled,
      action: parsed.data.action,
      failThreshold: parsed.data.fail_threshold,
      batchLimit: parsed.data.batch_limit,
    });
    await writeAdminLog({
      action: "link_health.settings",
      details: {
        enabled: settings.enabled,
        action: settings.action,
        fail_threshold: settings.failThreshold,
        batch_limit: settings.batchLimit,
      },
    });
    return NextResponse.json({
      settings: {
        enabled: settings.enabled,
        action: settings.action,
        fail_threshold: settings.failThreshold,
        batch_limit: settings.batchLimit,
        updated_at: settings.updatedAt,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save settings." },
      { status: 400 },
    );
  }
}

/**
 * POST actions:
 * - { action: "run", limit? } — run broken-link check now
 * - { action: "reactivate", id } — restore video to public
 */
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

  const runSchema = z.object({
    action: z.literal("run"),
    limit: z.number().int().min(1).max(100).optional(),
  });
  const reactivateSchema = z.object({
    action: z.literal("reactivate"),
    id: z.string().uuid(),
  });

  const asRun = runSchema.safeParse(body);
  if (asRun.success) {
    try {
      const result = await runBrokenLinkCheck({ limit: asRun.data.limit });
      await writeAdminLog({
        action: "admin.check_links",
        details: {
          checked: result.checked,
          healthy: result.healthy,
          failed: result.failed,
          deactivated: result.deactivated,
          unpublished: result.unpublished,
          flagged: result.flagged,
          action: result.action,
        },
      });
      const broken = await listBrokenLinkVideos(60);
      return NextResponse.json({ ok: true, result, broken });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Link check failed." },
        { status: 500 },
      );
    }
  }

  const asReactivate = reactivateSchema.safeParse(body);
  if (asReactivate.success) {
    try {
      const video = await reactivateVideoLink(asReactivate.data.id);
      const broken = await listBrokenLinkVideos(60);
      return NextResponse.json({ ok: true, video, broken });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Reactivate failed." },
        { status: 400 },
      );
    }
  }

  return NextResponse.json(
    { error: "Use action=run or action=reactivate." },
    { status: 400 },
  );
}
