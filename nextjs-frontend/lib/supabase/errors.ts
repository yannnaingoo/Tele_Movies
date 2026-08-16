/** Normalize undici/Supabase network failures into actionable messages. */
export function formatDataStoreError(error: unknown): string {
  if (!error) return "Unknown database error.";

  if (typeof error === "string") return error;

  const err = error as {
    message?: string;
    details?: string;
    hint?: string;
    code?: string;
    cause?: unknown;
  };

  const message = err.message || String(error);
  const cause =
    err.cause && typeof err.cause === "object"
      ? (err.cause as { code?: string; message?: string; hostname?: string })
      : null;
  const causeCode = cause?.code || "";
  const causeMessage = cause?.message || "";
  const hostname = cause?.hostname || "";

  if (
    /fetch failed/i.test(message) ||
    causeCode === "ENOTFOUND" ||
    causeCode === "ECONNREFUSED" ||
    causeCode === "ETIMEDOUT" ||
    causeCode === "UND_ERR_CONNECT_TIMEOUT"
  ) {
    const detail = [causeCode, causeMessage || hostname].filter(Boolean).join(" ");
    return (
      "Backend API disconnected or Database offline" +
      (detail ? ` (${detail})` : "") +
      ". Check NEXT_PUBLIC_SUPABASE_URL / network DNS and that the Supabase project is running."
    );
  }

  if (/is_active/i.test(message)) {
    return `${message}. Apply supabase/migrations/019_telegram_logs_and_link_health.sql`;
  }

  if (/permission denied for (table|relation)/i.test(message)) {
    return `${message}. Apply supabase/migrations/029_public_table_privileges.sql on this Supabase project.`;
  }

  const parts = [message, err.details, err.hint].filter(Boolean);
  return parts.join(" — ");
}

export function logDataStoreError(scope: string, error: unknown): void {
  const formatted = formatDataStoreError(error);
  const cause =
    error && typeof error === "object" && "cause" in error
      ? (error as { cause?: unknown }).cause
      : undefined;
  console.error(`[${scope}]`, formatted, cause ?? error);
}
