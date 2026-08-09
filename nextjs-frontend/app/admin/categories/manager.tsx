"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { slugifyLabel } from "@/lib/validation/catalog";

type Category = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  video_count: number;
};

type Form = {
  id?: string;
  name: string;
  slug: string;
  sort_order: number;
};

const empty: Form = { name: "", slug: "", sort_order: 0 };

function resetFormState(
  setForm: (value: Form) => void,
  setAutoSlug: (value: boolean) => void,
) {
  setForm(empty);
  setAutoSlug(true);
}

export default function CategoriesManager() {
  const [items, setItems] = useState<Category[]>([]);
  const [form, setForm] = useState<Form>(empty);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoSlug, setAutoSlug] = useState(true);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/categories");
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

  function onNameChange(name: string) {
    setForm((prev) => ({
      ...prev,
      name,
      slug: autoSlug ? slugifyLabel(name) : prev.slug,
    }));
  }

  function onSlugChange(raw: string) {
    if (raw.trim() === "") {
      setAutoSlug(true);
      setForm((prev) => ({
        ...prev,
        slug: slugifyLabel(prev.name),
      }));
      return;
    }
    setAutoSlug(false);
    setForm((prev) => ({ ...prev, slug: raw }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const payload = {
      ...form,
      slug: form.slug.trim() || slugifyLabel(form.name),
      sort_order: Number(form.sort_order) || 0,
    };
    const response = await fetch("/api/admin/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok || data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not save category.");
      return;
    }
    toast.success(form.id ? "Category updated." : "Category created.");
    resetFormState(setForm, setAutoSlug);
    void load();
  }

  async function remove(item: Category) {
    const ok = await confirm({
      title: "Delete category?",
      description: `Delete “${item.name}”? This is blocked if videos are still assigned.`,
      confirmLabel: "Delete category",
    });
    if (!ok) return;

    setBusyId(item.id);
    try {
      const response = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: item.id, delete: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Delete failed.");
        return;
      }
      toast.success(`Deleted “${item.name}”.`);
      if (form.id === item.id) {
        resetFormState(setForm, setAutoSlug);
      }
      void load();
    } finally {
      setBusyId(null);
    }
  }

  const formDirty = Boolean(form.id || form.name || form.slug || form.sort_order);

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Manage public video categories. Deletes are blocked while videos are still assigned.
      </p>

      <form onSubmit={save} className="admin-card grid gap-4 sm:grid-cols-2">
        <label className="admin-label">
          Name
          <input
            className="admin-input"
            required
            value={form.name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Only Fans"
          />
        </label>
        <label className="admin-label">
          Slug
          <input
            className="admin-input"
            required
            pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
            value={form.slug}
            onChange={(e) => onSlugChange(e.target.value)}
            placeholder="only-fans"
          />
          <span className="admin-help">
            {autoSlug
              ? "Auto-updating from Name. Edit to customize."
              : "Manual override on. Clear this field to resume auto-generate."}
          </span>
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
        <div className="flex flex-wrap items-end gap-2">
          <button className="admin-btn-primary" type="submit">
            {form.id ? <Pencil size={16} /> : <Plus size={16} />}
            {form.id ? "Update category" : "Add category"}
          </button>
          {formDirty && (
            <button
              type="button"
              className="admin-btn-secondary"
              onClick={() => resetFormState(setForm, setAutoSlug)}
            >
              {form.id ? "Cancel" : "Reset"}
            </button>
          )}
        </div>
      </form>

      <section className="space-y-2">
        {items.length === 0 ? (
          <p className="admin-empty">No categories yet. Apply migration 007, then add categories here.</p>
        ) : (
          <div className="admin-table-wrap overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Slug</th>
                  <th>Videos</th>
                  <th>Order</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="font-medium text-zinc-100">{item.name}</td>
                    <td className="text-zinc-500">/{item.slug}</td>
                    <td>{item.video_count}</td>
                    <td>{item.sort_order}</td>
                    <td>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className="admin-btn-secondary !px-2.5 !py-1.5"
                          onClick={() => {
                            setAutoSlug(false);
                            setForm({
                              id: item.id,
                              name: item.name,
                              slug: item.slug,
                              sort_order: item.sort_order,
                            });
                          }}
                        >
                          <Pencil size={14} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="admin-btn-danger !px-2.5 !py-1.5"
                          disabled={busyId === item.id}
                          onClick={() => void remove(item)}
                        >
                          <Trash2 size={14} />
                          {busyId === item.id ? "…" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
