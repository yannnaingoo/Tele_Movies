import { z } from "zod";

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase slug like myanmar or action");

export const categorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
  sort_order: z.number().int().min(0).max(100000).default(0),
  delete: z.boolean().optional(),
});

export const categoryDeleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
});

export const navLinkSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1).max(80),
  href: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine((value) => value.startsWith("/") || value.startsWith("https://"), {
      message: "Use a site path like /videos or an https:// URL",
    }),
  sort_order: z.number().int().min(0).max(100000).default(0),
  is_enabled: z.boolean().default(true),
  open_in_new_tab: z.boolean().default(false),
  delete: z.boolean().optional(),
});

export const navLinkDeleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
});

export function slugifyLabel(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip combining marks
    .replace(/[^a-z0-9\s-]/g, "") // drop special characters
    .trim()
    .replace(/[\s_]+/g, "-") // spaces/underscores → hyphen
    .replace(/-+/g, "-") // collapse repeats
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
