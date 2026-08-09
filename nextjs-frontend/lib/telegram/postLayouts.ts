/** Creative Telegram caption layouts + configurable inline keyboards. */

export type TelegramCategory = {
  name: string;
  slug: string;
};

export type LayoutVideo = {
  id: string;
  /** Caption title shown on Telegram (may be Burmese-localized). */
  title: string;
  /** Original English website title (never mutated in DB). */
  originalTitle?: string;
  description?: string | null;
  categories: TelegramCategory[];
};

export type LayoutResult = {
  style: "simple" | "full_override";
  caption: string;
  parseMode: "HTML";
};

export type TelegramButtonConfig = {
  id?: string;
  label: string;
  url_template: string;
  is_enabled: boolean;
  sort_order?: number;
};

export type InlineButton = { text: string; url: string };

const MAX_CAPTION = 1000;
const MAX_CATEGORY_BUTTONS = 6;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clampCaption(caption: string): string {
  if (caption.length <= MAX_CAPTION) return caption;
  return `${caption.slice(0, MAX_CAPTION - 1)}…`;
}

/** Final safety strip for caption body lines. */
function scrubCaptionLine(value: string): string {
  return value
    .replace(/#\S+/g, " ")
    .replace(/\b(RedTube|Eporner|XNXX|XVideos|Pornhub)\s*ID\s*:\s*\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Telegram caption only:
 * Line 1: 🎬 [Burmese title]
 * Line 2: [Burmese description] (optional)
 */
export function buildSimpleTelegramCaption(video: LayoutVideo): LayoutResult {
  const title = scrubCaptionLine(video.title);
  const blurb = scrubCaptionLine(video.description || "");

  const lines = [`🎬 <b>${escapeHtml(title)}</b>`];
  if (blurb) {
    lines.push(escapeHtml(blurb));
  }

  return {
    style: "simple",
    caption: clampCaption(lines.join("\n")),
    parseMode: "HTML",
  };
}

/** Full caption override — plain text escaped into HTML (buttons still attached separately). */
export function buildFullOverrideCaption(raw: string): LayoutResult {
  const text = scrubCaptionLine(raw);
  return {
    style: "full_override",
    caption: clampCaption(escapeHtml(text)),
    parseMode: "HTML",
  };
}

/** @deprecated Prefer buildSimpleTelegramCaption — kept for call-site compatibility. */
export function pickPostLayout(video: LayoutVideo): LayoutResult {
  return buildSimpleTelegramCaption(video);
}

export function isTelegramSafeButtonUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") return false;
    if (host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^(10\.|192\.168\.|169\.254\.)/.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

/** Resolve `{SITE_URL}`, `{VIDEO_ID}`, `{WATCH_URL}`, etc. */
export function resolveUrlTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{([A-Z0-9_]+)\}/gi, (_match, key: string) => {
    const value = vars[key.toUpperCase()];
    return value != null ? value : "";
  });
}

export function buildTemplateVars(input: {
  baseUrl: string;
  videoId: string;
  title: string;
  categories: TelegramCategory[];
}): Record<string, string> {
  const base = input.baseUrl.replace(/\/$/, "");
  const first = input.categories[0];
  return {
    SITE_URL: base,
    VIDEO_ID: input.videoId,
    WATCH_URL: `${base}/watch/${input.videoId}`,
    VIDEO_TITLE: encodeURIComponent(input.title),
    CATEGORY_SLUG: first?.slug ?? "",
    CATEGORY_NAME: first?.name ?? "",
  };
}

/**
 * Build Telegram inline_keyboard from admin-configured buttons,
 * optionally appending auto category chips.
 */
export function buildPostKeyboard(input: {
  baseUrl: string;
  videoId: string;
  title: string;
  categories: TelegramCategory[];
  buttons: TelegramButtonConfig[];
  includeCategoryButtons?: boolean;
}): { inline_keyboard: InlineButton[][] } | undefined {
  const base = input.baseUrl.replace(/\/$/, "");
  const vars = buildTemplateVars({
    baseUrl: base,
    videoId: input.videoId,
    title: input.title,
    categories: input.categories,
  });

  const customButtons: InlineButton[] = [];
  for (const button of input.buttons) {
    if (!button.is_enabled) continue;
    const label = button.label.trim().slice(0, 64);
    if (!label) continue;
    const url = resolveUrlTemplate(button.url_template.trim(), vars).trim();
    if (!url || !isTelegramSafeButtonUrl(url)) continue;
    customButtons.push({ text: label, url });
  }

  const rows: InlineButton[][] = [];

  // One custom button per row keeps labels readable on mobile.
  for (const button of customButtons) {
    rows.push([button]);
  }

  if (input.includeCategoryButtons !== false) {
    const categoryButtons = input.categories.slice(0, MAX_CATEGORY_BUTTONS).map((cat) => ({
      text: `📁 ${cat.name}`.slice(0, 64),
      url: `${base}/videos?category=${encodeURIComponent(cat.slug)}`,
    })).filter((btn) => isTelegramSafeButtonUrl(btn.url));

    const perRow = categoryButtons.length <= 3 ? categoryButtons.length || 1 : 2;
    for (let i = 0; i < categoryButtons.length; i += perRow) {
      rows.push(categoryButtons.slice(i, i + perRow));
    }
  }

  if (rows.length === 0) return undefined;
  return { inline_keyboard: rows };
}

/** Fallback when DB buttons table is missing / empty. */
export const DEFAULT_TELEGRAM_BUTTONS: TelegramButtonConfig[] = [
  {
    label: "▶️ ယခု ကြည့်ရန်နှိပ်ပါ",
    url_template: "{SITE_URL}/watch/{VIDEO_ID}",
    is_enabled: true,
    sort_order: 0,
  },
  {
    label: "🔍 ဗီဒီယိုများ ရှာဖွေရန်",
    url_template: "{SITE_URL}/videos",
    is_enabled: true,
    sort_order: 1,
  },
];
