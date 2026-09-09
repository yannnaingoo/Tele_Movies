import { z } from "zod";
import { DEFAULT_AD_DOMAIN, isAdDomainKey, normalizeAdDomainKey } from "@/lib/ads/domain";

export const placements = [
  "above_player",
  "below_player",
  "sidebar",
  "social_bar",
  "popunder",
  "smartlink",
] as const;

export const adSlotSchema = z
  .object({
    id: z.string().uuid().optional(),
    placement: z.enum(placements),
    code: z.string().min(1).max(20000),
    enabled: z.boolean(),
    display_order: z.number().int().min(0).max(1000),
    click_threshold: z.number().int().min(1).max(10).optional().default(3),
    domain: z
      .string()
      .trim()
      .max(253)
      .optional()
      .transform((value) => normalizeAdDomainKey(value))
      .refine((value) => value === DEFAULT_AD_DOMAIN || isAdDomainKey(value), {
        message: "Domain must be 'default' or a hostname like sithuvps.store.",
      }),
  })
  .superRefine(({ code, placement }, ctx) => {
    if (/javascript:\s*/i.test(code)) {
      ctx.addIssue({ code: "custom", message: "Only reviewed HTTPS Adsterra snippets are allowed." });
    }
    if (
      /<iframe[^>]+src=["'](?!https:\/\/[^"']*(adsterra|highperformancegate)[^"']*)/i.test(code)
    ) {
      ctx.addIssue({ code: "custom", message: "Only reviewed HTTPS Adsterra snippets are allowed." });
    }
    if (placement === "smartlink") {
      const looksLikeHttps =
        /^https:\/\//i.test(code.trim()) || /https:\/\/[^\s"'<>]+/i.test(code);
      if (!looksLikeHttps) {
        ctx.addIssue({
          code: "custom",
          message: "Smartlink must contain a valid https:// URL.",
        });
      }
    }
  });

export const videoSchema = z
  .object({
    id: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(240),
    description: z.string().trim().max(4000).optional(),
    source_url: z.string().url().max(2000),
    stream_url: z.string().url().max(2000).optional().or(z.literal("")),
    embed_url: z.string().url().max(2000).optional().or(z.literal("")),
    thumbnail_url: z.string().url().max(2000).optional().or(z.literal("")),
    category_ids: z.array(z.string().uuid()).max(20).optional(),
  })
  .refine((video) => Boolean(video.stream_url || video.embed_url), {
    message: "Add a stream URL or an embed URL.",
  });
