"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { LogIn } from "lucide-react";

type AuthStatus = {
  authenticated: boolean;
  needsBootstrap: boolean;
  tableReady: boolean;
  configError?: string | null;
};

export default function LoginPage() {
  const [login, setLogin] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [bootstrapSecret, setBootstrapSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<AuthStatus | null>(null);

  useEffect(() => {
    void (async () => {
      const response = await fetch("/api/admin/auth/me");
      const data = (await response.json()) as AuthStatus & { authenticated?: boolean };
      setStatus(data);
      if (data.authenticated) {
        location.assign("/admin/videos");
      }
    })();
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (status?.needsBootstrap) {
        const create = await fetch("/api/admin/admins", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username,
            email,
            password,
            role: "superadmin",
            bootstrapSecret,
          }),
        });
        const createdText = await create.text();
        let created: { error?: unknown; hint?: string } = {};
        try {
          created = createdText ? (JSON.parse(createdText) as typeof created) : {};
        } catch {
          setError(`Admin create failed (HTTP ${create.status}). ${createdText.slice(0, 200)}`);
          return;
        }
        if (!create.ok || created.error) {
          const message =
            typeof created.error === "string"
              ? created.error
              : "Could not create the first admin account.";
          setError(created.hint ? `${message} ${created.hint}` : message);
          return;
        }
      }

      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          login: status?.needsBootstrap ? username : login,
          password,
        }),
      });
      const text = await response.text();
      let data: { error?: unknown } = {};
      try {
        data = text ? (JSON.parse(text) as typeof data) : {};
      } catch {
        setError(`Login failed (HTTP ${response.status}). ${text.slice(0, 200)}`);
        return;
      }
      if (!response.ok || data.error) {
        setError(typeof data.error === "string" ? data.error : "Invalid credentials");
        return;
      }
      location.assign("/admin/videos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const bootstrap = Boolean(status?.needsBootstrap);

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <form onSubmit={onSubmit} className="admin-card w-full max-w-md space-y-5">
        <div className="space-y-2 text-center">
          <div className="admin-brand-mark mx-auto">MM</div>
          <h1 className="text-xl font-semibold tracking-tight">
            {bootstrap ? "Create first admin" : "Admin sign in"}
          </h1>
          <p className="text-sm text-zinc-400">
            {bootstrap
              ? "No admin accounts exist yet. Create the first admin using your server bootstrap secret."
              : "Sign in with your admin username or email."}
          </p>
        </div>

        {!status?.tableReady && status !== null && (
          <p className="rounded-lg border border-amber-700/50 bg-amber-950/40 p-3 text-sm text-amber-100">
            {status.configError || (
              <>
                Admin users table not ready. Apply migrations{" "}
                <code className="text-xs">009</code>–<code className="text-xs">011</code> and{" "}
                <code className="text-xs">029</code>.
              </>
            )}
          </p>
        )}

        {bootstrap ? (
          <>
            <label className="admin-label">
              Username
              <input
                className="admin-input"
                autoComplete="username"
                required
                minLength={3}
                maxLength={32}
                pattern="^[a-zA-Z0-9_]{3,32}$"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
              />
            </label>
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
            <label className="admin-label">
              Bootstrap secret
              <input
                className="admin-input"
                type="password"
                autoComplete="off"
                required
                minLength={8}
                value={bootstrapSecret}
                onChange={(e) => setBootstrapSecret(e.target.value)}
                placeholder="ADMIN_BOOTSTRAP_SECRET or ADMIN_SESSION_SECRET"
              />
            </label>
          </>
        ) : (
          <label className="admin-label">
            Username or Email
            <input
              className="admin-input"
              autoComplete="username"
              required
              minLength={3}
              maxLength={254}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder="admin or you@gmail.com"
            />
          </label>
        )}

        <label className="admin-label">
          Password
          <input
            className="admin-input"
            type="password"
            autoComplete={bootstrap ? "new-password" : "current-password"}
            required
            minLength={bootstrap ? 8 : 6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </label>

        <button className="admin-btn-primary w-full" disabled={busy} type="submit">
          <LogIn size={16} />
          {busy ? "Please wait…" : bootstrap ? "Create admin & sign in" : "Sign In"}
        </button>

        {!bootstrap && (
          <p className="text-center text-sm">
            <Link href="/admin/forgot-password" className="text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline">
              Forgot Password?
            </Link>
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
