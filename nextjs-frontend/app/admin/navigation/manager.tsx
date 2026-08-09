"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type NavLink = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  is_enabled: boolean;
  open_in_new_tab: boolean;
};

type Form = {
  id?: string;
  label: string;
  href: string;
  sort_order: number;
  is_enabled: boolean;
  open_in_new_tab: boolean;
};

const empty: Form = {
  label: "",
  href: "/",
  sort_order: 0,
  is_enabled: true,
  open_in_new_tab: false,
};

export default function NavigationManager() {
  const [items, setItems] = useState<NavLink[]>([]);
  const [form, setForm] = useState<Form>(empty);
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/nav-links");
    const data = await response.json();
    if (data.error && !data.data) {
      toast.error(String(data.error));
      setItems([]);
      return;
    }
    setItems(data.data ?? []);
  };

  useEffect(() => {
    void load();
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setStatus("");
    const response = await fetch("/api/admin/nav-links", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await response.json();
    if (!response.ok || data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not save link.");
      return;
    }
    toast.success(form.id ? "Nav link updated." : "Nav link created.");
    setForm(empty);
    void load();
  }

  async function remove(item: NavLink) {
    const ok = await confirm({
      title: "Delete nav link?",
      description: `Delete “${item.label}” (${item.href})?`,
      confirmLabel: "Delete link",
    });
    if (!ok) return;
    setBusyId(item.id);
    setStatus("");
    try {
      const response = await fetch("/api/admin/nav-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: item.id, delete: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Delete failed.");
        return;
      }
      toast.success(`Deleted “${item.label}”.`);
      if (form.id === item.id) setForm(empty);
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleEnabled(item: NavLink) {
    setBusyId(item.id);
    setStatus("");
    try {
      const response = await fetch("/api/admin/nav-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...item, is_enabled: !item.is_enabled }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setStatus(data.error ? String(data.error) : "Update failed.");
        return;
      }
      setStatus(`${item.label} is now ${!item.is_enabled ? "visible" : "hidden"}.`);
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function move(item: NavLink, direction: -1 | 1) {
    const index = items.findIndex((row) => row.id === item.id);
    const swap = items[index + direction];
    if (!swap) return;
    setBusyId(item.id);
    try {
      const response = await fetch("/api/admin/nav-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reorder: [
            { id: item.id, sort_order: swap.sort_order },
            { id: swap.id, sort_order: item.sort_order },
          ],
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setStatus(data.error ? String(data.error) : "Reorder failed.");
        return;
      }
      setItems(data.data ?? []);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Control public header links. Hidden links stay in this list but do not appear on the site.
      </p>

      <form onSubmit={save} className="admin-card grid gap-4 sm:grid-cols-2">
        <label className="admin-label">
          Label
          <input
            className="admin-input"
            required
            value={form.label}
            onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
          />
        </label>
        <label className="admin-label">
          URL path
          <input
            className="admin-input"
            required
            placeholder="/videos or https://…"
            value={form.href}
            onChange={(e) => setForm((prev) => ({ ...prev, href: e.target.value }))}
          />
        </label>
        <label className="admin-label">
          Sort order
          <input
            className="admin-input"
            type="number"
            min={0}
            value={form.sort_order}
            onChange={(e) => setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) }))}
          />
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.is_enabled}
              onChange={(e) => setForm((prev) => ({ ...prev, is_enabled: e.target.checked }))}
            />
            Visible
          </label>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.open_in_new_tab}
              onChange={(e) => setForm((prev) => ({ ...prev, open_in_new_tab: e.target.checked }))}
            />
            Open in new tab
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
          <button className="admin-btn-primary" type="submit">
            {form.id ? <Pencil size={16} /> : <Plus size={16} />}
            {form.id ? "Update link" : "Add link"}
          </button>
          {form.id && (
            <button type="button" className="admin-btn-secondary" onClick={() => setForm(empty)}>
              Cancel
            </button>
          )}
        </div>
        {status && <p className="admin-status sm:col-span-2">{status}</p>}
      </form>

      <section className="space-y-2">
        {items.length === 0 ? (
          <p className="admin-empty">No nav links yet. Apply migration 008, then add links here.</p>
        ) : (
          items.map((item, index) => (
            <article key={item.id} className="admin-list-row">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <b className={!item.is_enabled ? "text-zinc-500 line-through" : "text-zinc-100"}>
                    {item.label}
                  </b>
                  {item.is_enabled ? (
                    <span className="admin-badge-success">Visible</span>
                  ) : (
                    <span className="admin-badge-muted">Hidden</span>
                  )}
                  {item.open_in_new_tab && <span className="admin-badge-warn">New tab</span>}
                </div>
                <p className="mt-1 text-sm text-zinc-500">
                  {item.href} · order {item.sort_order}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn-secondary !px-2.5 !py-1.5"
                  disabled={index === 0 || busyId === item.id}
                  onClick={() => void move(item, -1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="admin-btn-secondary !px-2.5 !py-1.5"
                  disabled={index === items.length - 1 || busyId === item.id}
                  onClick={() => void move(item, 1)}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="admin-btn-secondary !px-2.5 !py-1.5"
                  onClick={() =>
                    setForm({
                      id: item.id,
                      label: item.label,
                      href: item.href,
                      sort_order: item.sort_order,
                      is_enabled: item.is_enabled,
                      open_in_new_tab: item.open_in_new_tab,
                    })
                  }
                >
                  <Pencil size={14} />
                  Edit
                </button>
                <button
                  type="button"
                  className="admin-btn-secondary !px-2.5 !py-1.5"
                  disabled={busyId === item.id}
                  onClick={() => void toggleEnabled(item)}
                >
                  {item.is_enabled ? <EyeOff size={14} /> : <Eye size={14} />}
                  {item.is_enabled ? "Hide" : "Show"}
                </button>
                <button
                  type="button"
                  className="admin-btn-danger !px-2.5 !py-1.5"
                  disabled={busyId === item.id}
                  onClick={() => void remove(item)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
