"use client";

import { FormEvent, useEffect, useState } from "react";
import { Pencil, Plus, Save, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type Admin = {
  id: string;
  username: string;
  email: string;
  role: string;
  created_at: string;
};

type Me = { id: string; username: string; role: string } | null;

type EditDraft = {
  username: string;
  email: string;
  role: "admin" | "superadmin";
  password: string;
};

export default function AdminsManager() {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [me, setMe] = useState<Me>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "superadmin">("admin");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const [listRes, meRes] = await Promise.all([
      fetch("/api/admin/admins"),
      fetch("/api/admin/auth/me"),
    ]);
    const listData = await listRes.json();
    const meData = await meRes.json();
    if (!listRes.ok) {
      toast.error(listData.error ? String(listData.error) : "Failed to load admins.");
      setAdmins([]);
    } else {
      setAdmins(listData.data ?? []);
    }
    setMe(meData.admin ?? null);
  };

  useEffect(() => {
    void load();
  }, []);

  async function createAdmin(event: FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/admin/admins", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, email, password, role }),
    });
    const data = await response.json();
    if (!response.ok || data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not create admin.");
      return;
    }
    toast.success(`Created admin “${username}”.`);
    setUsername("");
    setEmail("");
    setPassword("");
    setRole("admin");
    setShowForm(false);
    void load();
  }

  function startEdit(admin: Admin) {
    setEditingId(admin.id);
    setDraft({
      username: admin.username,
      email: admin.email ?? "",
      role: (admin.role === "superadmin" ? "superadmin" : "admin") as "admin" | "superadmin",
      password: "",
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(null);
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingId || !draft) return;
    setBusyId(editingId);
    try {
      const payload: Record<string, unknown> = {
        id: editingId,
        username: draft.username,
        email: draft.email,
        role: draft.role,
      };
      if (draft.password.trim()) payload.password = draft.password;

      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Update failed.");
        return;
      }
      toast.success(`Updated “${draft.username}”.`);
      cancelEdit();
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(admin: Admin) {
    if (me?.id === admin.id) {
      toast.error("You cannot delete the account you are signed in as.");
      return;
    }
    const ok = await confirm({
      title: "Delete admin?",
      description: `Permanently remove “${admin.username}” (${admin.email || "no email"})?`,
      confirmLabel: "Delete admin",
    });
    if (!ok) return;

    setBusyId(admin.id);
    try {
      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: admin.id, delete: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Delete failed.");
        return;
      }
      toast.success(`Deleted “${admin.username}”.`);
      void load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="admin-page-intro">
          Create and edit admin accounts. Passwords are stored as bcrypt hashes.
          {me ? (
            <>
              {" "}
              Signed in as <b className="text-zinc-200">{me.username}</b>.
            </>
          ) : null}
        </p>
        <button type="button" className="admin-btn-primary" onClick={() => setShowForm((v) => !v)}>
          <UserPlus size={16} />
          {showForm ? "Close form" : "Create Admin"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={createAdmin} className="admin-card grid max-w-2xl gap-4 sm:grid-cols-2">
          <label className="admin-label">
            Username
            <input
              className="admin-input"
              required
              minLength={3}
              maxLength={32}
              pattern="^[a-zA-Z0-9_]{3,32}$"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className="admin-label">
            Email
            <input
              className="admin-input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
            />
          </label>
          <label className="admin-label sm:col-span-2">
            Password
            <input
              className="admin-input"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="admin-label">
            Role
            <select
              className="admin-select"
              value={role}
              onChange={(e) => setRole(e.target.value as "admin" | "superadmin")}
            >
              <option value="admin">admin</option>
              <option value="superadmin">superadmin</option>
            </select>
          </label>
          <div className="flex items-end">
            <button className="admin-btn-primary" type="submit">
              <Plus size={16} />
              Create account
            </button>
          </div>
        </form>
      )}

      <section className="space-y-2">
        {admins.length === 0 ? (
          <p className="admin-empty">No admins found.</p>
        ) : (
          admins.map((admin) => {
            const isSelf = me?.id === admin.id;
            const isEditing = editingId === admin.id && draft;

            if (isEditing) {
              return (
                <form key={admin.id} onSubmit={saveEdit} className="admin-card grid gap-4 sm:grid-cols-2">
                  <label className="admin-label">
                    Username
                    <input
                      className="admin-input"
                      required
                      minLength={3}
                      maxLength={32}
                      pattern="^[a-zA-Z0-9_]{3,32}$"
                      value={draft.username}
                      onChange={(e) => setDraft({ ...draft, username: e.target.value })}
                    />
                  </label>
                  <label className="admin-label">
                    Email
                    <input
                      className="admin-input"
                      type="email"
                      required
                      value={draft.email}
                      onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    />
                  </label>
                  <label className="admin-label">
                    Role
                    <select
                      className="admin-select"
                      value={draft.role}
                      onChange={(e) =>
                        setDraft({ ...draft, role: e.target.value as "admin" | "superadmin" })
                      }
                    >
                      <option value="admin">admin</option>
                      <option value="superadmin">superadmin</option>
                    </select>
                  </label>
                  <label className="admin-label">
                    New password
                    <span className="admin-help">Optional — leave blank to keep current</span>
                    <input
                      className="admin-input"
                      type="password"
                      minLength={8}
                      value={draft.password}
                      onChange={(e) => setDraft({ ...draft, password: e.target.value })}
                      placeholder="••••••••"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <button className="admin-btn-primary" type="submit" disabled={busyId === admin.id}>
                      <Save size={16} />
                      {busyId === admin.id ? "Saving…" : "Save"}
                    </button>
                    <button type="button" className="admin-btn-secondary" onClick={cancelEdit}>
                      Cancel
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <article key={admin.id} className="admin-list-row">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-zinc-100">{admin.username}</b>
                    {isSelf && <span className="admin-badge-warn">You</span>}
                    <span className="admin-badge-muted capitalize">{admin.role}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-500">
                    {admin.email || "no email"} · created {new Date(admin.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="admin-btn-secondary" onClick={() => startEdit(admin)}>
                    <Pencil size={16} />
                    Edit
                  </button>
                  <button
                    type="button"
                    className="admin-btn-danger"
                    disabled={isSelf || busyId === admin.id || admins.length <= 1}
                    title={
                      isSelf
                        ? "Cannot delete the signed-in admin"
                        : admins.length <= 1
                          ? "Cannot delete the last admin"
                          : "Delete admin"
                    }
                    onClick={() => void remove(admin)}
                  >
                    <Trash2 size={16} />
                    {busyId === admin.id ? "Deleting…" : "Delete"}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
