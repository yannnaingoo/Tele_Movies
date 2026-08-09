import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { parseTitleImportPayload } from "@/lib/telegram/titles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const titleSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(500),
  is_pinned: z.boolean().optional().default(false),
});

const deleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
});

const pinSchema = z.object({
  id: z.string().uuid(),
  is_pinned: z.boolean(),
});

const importSchema = z.object({
  import: z.literal(true),
  payload: z.string().min(1).max(500_000),
});

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const { data, error } = await db
      .from("telegram_titles")
      .select("id,title,is_pinned,used_count,created_at")
      .order("is_pinned", { ascending: false })
      .order("used_count", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) {
      const missing = /telegram_titles|schema cache|PGRST/i.test(error.message);
      return NextResponse.json(
        {
          error: missing
            ? "Apply supabase/migrations/023_telegram_titles.sql in the Supabase SQL editor."
            : error.message,
          data: [],
        },
        { status: missing ? 503 : 400 },
      );
    }
    return NextResponse.json({ data: data ?? [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }

  const deleteParsed = deleteSchema.safeParse(body);
  if (deleteParsed.success) {
    const { data: existing } = await db
      .from("telegram_titles")
      .select("id,title")
      .eq("id", deleteParsed.data.id)
      .maybeSingle();
    const { error } = await db.from("telegram_titles").delete().eq("id", deleteParsed.data.id);
    if (!error) {
      await writeAdminLog({
        action: "telegram_title.delete",
        details: { id: deleteParsed.data.id, title: existing?.title },
      });
    }
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  const pinParsed = pinSchema.safeParse(body);
  if (pinParsed.success && !(body as { title?: unknown }).title) {
    const { data, error } = await db
      .from("telegram_titles")
      .update({ is_pinned: pinParsed.data.is_pinned })
      .eq("id", pinParsed.data.id)
      .select("id,title,is_pinned,used_count,created_at")
      .single();
    if (!error && data) {
      await writeAdminLog({
        action: "telegram_title.pin",
        details: { id: data.id, is_pinned: data.is_pinned },
      });
    }
    return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
  }

  const importParsed = importSchema.safeParse(body);
  if (importParsed.success) {
    const titles = parseTitleImportPayload(importParsed.data.payload);
    if (titles.length === 0) {
      return NextResponse.json({ error: "No titles found in import payload." }, { status: 400 });
    }

    const unique = [
      ...new Map(
        titles
          .map((t) => t.trim())
          .filter(Boolean)
          .map((t) => [t.toLowerCase(), t]),
      ).values(),
    ];
    const rows = unique.map((title) => ({ title, is_pinned: false, used_count: 0 }));

    let inserted = 0;
    let skipped = 0;
    const chunkSize = 40;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { data, error } = await db
        .from("telegram_titles")
        .upsert(chunk, { onConflict: "title", ignoreDuplicates: true })
        .select("id");
      if (error) {
        for (const row of chunk) {
          const result = await db.from("telegram_titles").insert(row).select("id").maybeSingle();
          if (result.error) skipped += 1;
          else inserted += 1;
        }
      } else {
        const count = data?.length ?? 0;
        inserted += count;
        skipped += chunk.length - count;
      }
    }

    await writeAdminLog({
      action: "telegram_title.import",
      details: { requested: titles.length, unique: unique.length, inserted, skipped },
    });

    return NextResponse.json({
      imported: inserted,
      skipped,
      unique: unique.length,
      requested: titles.length,
    });
  }

  const parsed = titleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id, title, is_pinned } = parsed.data;
  const payload = { title, is_pinned: Boolean(is_pinned) };
  const query = id
    ? db.from("telegram_titles").update(payload).eq("id", id)
    : db.from("telegram_titles").insert({ ...payload, used_count: 0 });
  const { data, error } = await query.select("id,title,is_pinned,used_count,created_at").single();
  if (!error && data) {
    await writeAdminLog({
      action: id ? "telegram_title.update" : "telegram_title.create",
      details: { id: data.id, title: data.title, is_pinned: data.is_pinned },
    });
  }
  return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
}
