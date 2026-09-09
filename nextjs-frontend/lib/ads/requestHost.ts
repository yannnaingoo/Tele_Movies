import { headers } from "next/headers";

/** Incoming public hostname (first value if a proxy sends a comma list). */
export async function getRequestHostname(): Promise<string | null> {
  const headerStore = await headers();
  return (
    headerStore.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    headerStore.get("host") ||
    null
  );
}
