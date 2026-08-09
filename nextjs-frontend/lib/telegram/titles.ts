import { createAdminDataClient } from "@/lib/supabase/server";

export type TelegramTitleRow = {
  id: string;
  title: string;
  is_pinned: boolean;
  used_count: number;
  created_at: string;
};

type AdminDb = Awaited<ReturnType<typeof createAdminDataClient>>;

/**
 * Claim a managed Telegram title for the next auto-post.
 * 1) Prefer pinned (then unpin + increment used_count)
 * 2) Else unused (used_count = 0), random among a batch
 * 3) Else random among recent titles
 * Returns null when the pool is empty (caller should fall back to AI localization).
 */
export async function getRandomOrPinnedTitle(
  db?: AdminDb,
): Promise<{ id: string; title: string } | null> {
  const client = db ?? (await createAdminDataClient());

  const { data: pinned, error: pinnedError } = await client
    .from("telegram_titles")
    .select("id,title,used_count")
    .eq("is_pinned", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (pinnedError) {
    // Table missing until migration 023 is applied.
    if (/telegram_titles|schema cache|PGRST/i.test(pinnedError.message)) {
      console.warn("[telegram_titles] unavailable:", pinnedError.message);
      return null;
    }
    throw new Error(pinnedError.message);
  }

  if (pinned) {
    const { error } = await client
      .from("telegram_titles")
      .update({
        is_pinned: false,
        used_count: (pinned.used_count ?? 0) + 1,
      })
      .eq("id", pinned.id);
    if (error) console.warn("[telegram_titles] pinned claim update failed", error.message);
    return { id: pinned.id, title: pinned.title };
  }

  const { data: unused, error: unusedError } = await client
    .from("telegram_titles")
    .select("id,title,used_count")
    .eq("used_count", 0)
    .order("created_at", { ascending: true })
    .limit(80);

  if (unusedError) throw new Error(unusedError.message);

  let pool = unused ?? [];
  if (pool.length === 0) {
    const { data: anyRows, error: anyError } = await client
      .from("telegram_titles")
      .select("id,title,used_count")
      .order("used_count", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(80);
    if (anyError) throw new Error(anyError.message);
    pool = anyRows ?? [];
  }

  if (pool.length === 0) return null;

  const pick = pool[Math.floor(Math.random() * pool.length)];
  const { error } = await client
    .from("telegram_titles")
    .update({ used_count: (pick.used_count ?? 0) + 1 })
    .eq("id", pick.id);
  if (error) console.warn("[telegram_titles] claim update failed", error.message);

  return { id: pick.id, title: pick.title };
}

/** Parse pasted titles from newlines, JSON string arrays, or [{title}] objects. */
export function parseTitleImportPayload(raw: string): string[] {
  const text = raw.trim();
  if (!text) return [];

  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => {
            if (typeof item === "string") return item.trim();
            if (item && typeof item === "object" && "title" in item) {
              return String((item as { title: unknown }).title ?? "").trim();
            }
            return "";
          })
          .filter(Boolean);
      }
      if (parsed && typeof parsed === "object" && "titles" in parsed) {
        const titles = (parsed as { titles: unknown }).titles;
        if (Array.isArray(titles)) {
          return titles.map((t) => String(t ?? "").trim()).filter(Boolean);
        }
      }
    } catch {
      /* fall through to line split */
    }
  }

  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean);
}
