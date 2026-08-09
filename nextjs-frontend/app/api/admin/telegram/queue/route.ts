import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import {
  addVideoToTelegramQueue,
  listTelegramQueue,
  removeVideoFromTelegramQueue,
  reorderTelegramQueue,
  searchTelegramEligibleVideos,
} from "@/lib/telegram/dailyPost";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const mutateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    videoId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("remove"),
    videoId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reorder"),
    videoIds: z.array(z.string().uuid()).min(1).max(200),
  }),
]);

export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const search = request.nextUrl.searchParams.get("q")?.trim() || "";
  const mode = request.nextUrl.searchParams.get("mode")?.trim() || "queue";

  try {
    if (mode === "search") {
      const data = await searchTelegramEligibleVideos(search, 25);
      return NextResponse.json({ data });
    }
    const queue = await listTelegramQueue(100);
    return NextResponse.json(queue);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Queue load failed." },
      { status: 500 },
    );
  }
}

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

  const parsed = mutateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    if (parsed.data.action === "add") {
      await addVideoToTelegramQueue(parsed.data.videoId);
    } else if (parsed.data.action === "remove") {
      await removeVideoFromTelegramQueue(parsed.data.videoId);
    } else {
      await reorderTelegramQueue(parsed.data.videoIds);
    }
    const queue = await listTelegramQueue(100);
    return NextResponse.json({ ok: true, ...queue });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Queue update failed." },
      { status: 400 },
    );
  }
}
