/**
 * Public Telegram community / channel URL used by navbar, watch CTA, footer, and mobile FAB.
 * Set NEXT_PUBLIC_TELEGRAM_URL (e.g. https://t.me/yourchannel).
 */
export const TELEGRAM_COMMUNITY_URL =
  process.env.NEXT_PUBLIC_TELEGRAM_URL?.trim() || "https://t.me/yourchannel";

export const TELEGRAM_LINK_PROPS = {
  href: TELEGRAM_COMMUNITY_URL,
  target: "_blank" as const,
  rel: "noopener noreferrer",
};
