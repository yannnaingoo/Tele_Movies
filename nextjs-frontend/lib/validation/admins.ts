import { z } from "zod";

export const adminLoginSchema = z.object({
  login: z.string().trim().min(3).max(254),
  password: z.string().min(6).max(200),
});

// Back-compat alias for clients still sending { username }
export const adminLoginCompatSchema = z
  .object({
    login: z.string().trim().min(3).max(254).optional(),
    username: z.string().trim().min(3).max(254).optional(),
    password: z.string().min(6).max(200),
  })
  .transform((value) => ({
    login: (value.login || value.username || "").trim(),
    password: value.password,
  }))
  .refine((value) => value.login.length >= 3, { message: "Username or email is required." });

export const adminCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{3,32}$/, "Username must be 3–32 chars: letters, numbers, underscore"),
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(8).max(200),
  role: z.enum(["admin", "superadmin"]).default("admin"),
});

export const adminUpdateSchema = z.object({
  id: z.string().uuid(),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{3,32}$/, "Username must be 3–32 chars: letters, numbers, underscore"),
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  role: z.enum(["admin", "superadmin"]).optional(),
  password: z
    .string()
    .max(200)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine((v) => v === undefined || v.length >= 8, {
      message: "Password must be at least 8 characters",
    }),
});

export const adminDeleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(8).max(200),
});

export function looksLikeEmail(value: string): boolean {
  return value.includes("@");
}
