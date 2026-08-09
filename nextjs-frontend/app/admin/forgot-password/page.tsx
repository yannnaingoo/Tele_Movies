"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Mail } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setError(typeof data.error === "string" ? data.error : "Could not send reset email.");
        return;
      }
      setMessage(typeof data.message === "string" ? data.message : "Check your email for a reset link.");
    } catch {
      setError("Request failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <form onSubmit={onSubmit} className="admin-card w-full max-w-md space-y-5">
        <div className="space-y-2 text-center">
          <div className="admin-brand-mark mx-auto">MM</div>
          <h1 className="text-xl font-semibold tracking-tight">Forgot password</h1>
          <p className="text-sm text-zinc-400">
            Enter the Gmail address on your admin account. We&apos;ll email a reset link if it matches.
          </p>
        </div>

        <label className="admin-label">
          Email
          <input
            className="admin-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@gmail.com"
          />
        </label>

        <button className="admin-btn-primary w-full" disabled={busy} type="submit">
          <Mail size={16} />
          {busy ? "Sending…" : "Send reset link"}
        </button>

        <p className="text-center text-sm">
          <Link href="/admin/login" className="text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline">
            Back to sign in
          </Link>
        </p>

        {message && (
          <p className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-sm text-emerald-100" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-200" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
