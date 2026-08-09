import { randomBytes } from "crypto";

const ALLOWED_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/svg+xml": ".svg",
  "image/webp": ".webp",
};

const MAX_BYTES = 2 * 1024 * 1024; // 2MB
/** Data-URL fallback stays small enough for Workers (no local disk). */
const DATA_URL_MAX_BYTES = 400 * 1024;

export function logoUploadDir(): string {
  // Sync helper for local tooling; Cloudflare upload path uses saveLogoUpload().
  return `${process.cwd()}/public/uploads/logos`;
}

export function isAllowedLogoFile(file: File): { ok: true; ext: string } | { ok: false; error: string } {
  const mime = (file.type || "").toLowerCase();
  const ext = ALLOWED_MIME[mime];
  if (!ext) {
    return { ok: false, error: "Only PNG, JPG, SVG, or WebP logos are allowed." };
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return { ok: false, error: "Logo must be under 2MB." };
  }
  return { ok: true, ext };
}

function toDataUrl(mime: string, buffer: Buffer): string {
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

/** Save uploaded logo; uses local disk when available, otherwise a data URL (Cloudflare). */
export async function saveLogoUpload(file: File): Promise<string> {
  const check = isAllowedLogoFile(file);
  if (!check.ok) throw new Error(check.error);

  const mime = (file.type || "image/png").toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    const { mkdir, writeFile } = await import("fs/promises");
    const path = await import("path");
    const dir = path.resolve(process.cwd(), "public", "uploads", "logos");
    await mkdir(dir, { recursive: true });
    const name = `logo-${Date.now()}-${randomBytes(4).toString("hex")}${check.ext}`;
    await writeFile(path.join(dir, name), buffer);
    return `/uploads/logos/${name}`;
  } catch {
    if (buffer.byteLength > DATA_URL_MAX_BYTES) {
      throw new Error(
        "This host cannot write local upload files. Use a logo under 400KB, or paste an HTTPS image URL instead.",
      );
    }
    return toDataUrl(mime, buffer);
  }
}

export async function removeLocalLogoIfOwned(url: string | null | undefined): Promise<void> {
  if (!url || url.startsWith("data:")) return;
  let relative: string | null = null;
  try {
    if (url.startsWith("/uploads/logos/")) {
      relative = url.split("?")[0] ?? null;
    } else {
      const parsed = new URL(url);
      if (parsed.pathname.startsWith("/uploads/logos/")) relative = parsed.pathname;
    }
  } catch {
    return;
  }
  if (!relative) return;

  try {
    const { unlink } = await import("fs/promises");
    const path = await import("path");
    const publicRoot = path.resolve(process.cwd(), "public");
    const absolute = path.resolve(publicRoot, relative.replace(/^\/+/, ""));
    if (!absolute.startsWith(publicRoot + path.sep)) return;
    await unlink(absolute);
  } catch {
    // ignore missing / read-only FS
  }
}
