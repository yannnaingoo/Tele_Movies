import { z } from "zod";

const optionalString = z.string().trim().max(2000).nullable().optional();

export const selectorListingSchema = z.object({
  item_selector: z.string().trim().min(1).max(1000),
  link_attr: z.string().trim().min(1).max(100).default("href"),
  url_regex: optionalString,
  url_template: optionalString,
  same_host_only: z.boolean().default(true),
  path_regex: optionalString,
});

export const selectorDetailSchema = z.object({
  title_selector: z.string().trim().min(1).max(1000),
  title_attr: optionalString,
  description_selector: optionalString,
  description_attr: optionalString,
  thumbnail_selector: optionalString,
  thumbnail_attr: optionalString,
  stream_selector: optionalString,
  stream_attr: optionalString,
  embed_selector: optionalString,
  embed_attr: optionalString,
});

export const selectorFallbacksSchema = z.object({
  playback_heuristics: z.boolean().default(true),
  thumbnail_heuristics: z.boolean().default(true),
});

export const selectorsSchema = z.object({
  listing: selectorListingSchema,
  detail: selectorDetailSchema,
  fallbacks: selectorFallbacksSchema.default({ playback_heuristics: true, thumbnail_heuristics: true }),
});

// Prefer a dedicated delete payload so clients can send { id, delete: true } only.
export const scraperSourceDeleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
  // Optional passthrough fields ignored when delete is set
  name: z.string().optional(),
  display_name: z.string().optional(),
  base_url: z.string().optional(),
  listing_url: z.string().optional(),
  is_enabled: z.boolean().optional(),
  max_detail_pages: z.number().optional(),
  selectors: z.any().optional(),
  notes: z.any().optional(),
});

export const scraperSourceSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase slug like yametsanda"),
  display_name: z.string().trim().min(1).max(120),
  base_url: z.string().url().max(2000).refine((u) => u.startsWith("https://"), "base_url must be https"),
  listing_url: z.string().url().max(2000).refine((u) => u.startsWith("https://"), "listing_url must be https"),
  is_enabled: z.boolean().default(true),
  max_detail_pages: z.number().int().min(1).max(500).default(5),
  selectors: selectorsSchema,
  notes: z.string().trim().max(4000).nullable().optional(),
  delete: z.boolean().optional(),
});

export type ScraperSourceInput = z.infer<typeof scraperSourceSchema>;
