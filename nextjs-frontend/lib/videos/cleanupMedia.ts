import { unlink } from "fs/promises";
import path from "path";

/**
 * Videos usually store remote stream/thumbnail URLs.
 * On permanent delete, remove files only when the URL points at a local path under
 * nextjs-frontend/public/uploads or public/media.
 * No-ops on Cloudflare / read-only filesystems.
 */
export async function cleanupVideoMedia(urls: Array<string | null | undefined>): Promise<string[]> {
  const removed: string[] = [];
  let publicRoot: string;
  try {
    publicRoot = path.resolve(process.cwd(), "public");
  } catch {
    return removed;
  }

  for (const raw of urls) {
    if (!raw || raw.startsWith("data:")) continue;

    let relativePath: string | null = null;
    try {
      if (raw.startsWith("/uploads/") || raw.startsWith("/media/")) {
        relativePath = raw.split("?")[0] ?? null;
      } else {
        const parsed = new URL(raw);
        if (parsed.pathname.startsWith("/uploads/") || parsed.pathname.startsWith("/media/")) {
          relativePath = parsed.pathname;
        }
      }
    } catch {
      continue;
    }

    if (!relativePath) continue;

    const absolute = path.resolve(publicRoot, relativePath.replace(/^\/+/, ""));
    if (!absolute.startsWith(publicRoot + path.sep)) continue;

    try {
      await unlink(absolute);
      removed.push(absolute);
    } catch {
      // Missing file or read-only FS is fine — DB row delete still proceeds.
    }
  }

  return removed;
}
