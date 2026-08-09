type Props = {
  title?: string;
  message: string;
};

/** Clear banner when Supabase / backend is unreachable. */
export function DatabaseErrorBanner({
  title = "Backend API disconnected or Database offline",
  message,
}: Props) {
  return (
    <section
      className="rounded-xl border px-4 py-4"
      style={{
        borderColor: "rgba(248, 113, 113, 0.45)",
        background: "rgba(127, 29, 29, 0.25)",
        color: "#fecaca",
      }}
      role="alert"
    >
      <h2 className="text-sm font-semibold text-rose-200">{title}</h2>
      <p className="mt-1 text-sm text-rose-100/90">{message}</p>
      <p className="mt-2 text-xs text-rose-200/70">
        On Cloudflare: set{" "}
        <code className="text-rose-100">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
        <code className="text-rose-100">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
        <code className="text-rose-100">SUPABASE_SERVICE_ROLE_KEY</code> under Worker{" "}
        <strong className="font-semibold text-rose-100">Settings → Variables and Secrets</strong>{" "}
        (Runtime), and also as Build variables for <code className="text-rose-100">NEXT_PUBLIC_*</code>.
        Locally use <code className="text-rose-100">.env.local</code>.
      </p>
    </section>
  );
}
