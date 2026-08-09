"use client";

import Link from "next/link";
import { FormEvent, Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = useMemo(() => searchParams.get("token")?.trim() ?? "", [searchParams]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!token) {
      setError("Missing reset token. Open the link from your email.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setError(typeof data.error === "string" ? data.error : "Could not reset password.");
        return;
      }
      setMessage(typeof data.message === "string" ? data.message : "Password updated.");
    } catch {
      setError("Request failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="admin-card w-full max-w-md space-y-5">
      <div className="space-y-2 text-center">
        <div className="admin-brand-mark mx-auto">MM</div>
        <h1 className="text-xl font-semibold tracking-tight">Reset password</h1>
        <p className="text-sm text-zinc-400">Choose a new password for your admin account.</p>
      </div>

      {!token && (
        <p className="rounded-lg border border-amber-700/50 bg-amber-950/40 p-3 text-sm text-amber-100">
          This page needs a valid <code>token</code> from the reset email.
        </p>
      )}

      <label className="admin-label">
        New password
        <input
          className="admin-input"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />
      </label>

      <label className="admin-label">
        Confirm password
        <input
          className="admin-input"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="••••••••"
        />
      </label>

      <button className="admin-btn-primary w-full" disabled={busy || !token} type="submit">
        <KeyRound size={16} />
        {busy ? "Saving…" : "Update password"}
      </button>

      <p className="text-center text-sm">
        <Link href="/admin/login" className="text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline">
          Back to sign in
        </Link>
      </p>

      {message && (
        <p className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-sm text-emerald-100" role="status">
          {message}{" "}
          <Link href="/admin/login" className="underline">
            Sign in
          </Link>
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <Suspense fallback={<div className="admin-card w-full max-w-md p-6 text-sm text-zinc-400">Loading…</div>}>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
