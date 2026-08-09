"use client";

import { FormEvent, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type PostButton = {
  id: string;
  label: string;
  url_template: string;
  is_enabled: boolean;
  sort_order: number;
};

type Props = {
  onChanged?: () => void;
};

export default function TelegramButtonsCard({ onChanged }: Props) {
  const [buttons, setButtons] = useState<PostButton[]>([]);
  const [includeCategories, setIncludeCategories] = useState(true);
  const [variables, setVariables] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [urlTemplate, setUrlTemplate] = useState("{SITE_URL}/watch/{VIDEO_ID}");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/telegram-buttons");
    const data = await response.json();
    if (!response.ok || data.error) {
      setLoadError(typeof data.error === "string" ? data.error : "Failed to load buttons.");
      setButtons([]);
      return;
    }
    setLoadError(null);
    setButtons(data.data ?? []);
    setIncludeCategories(data.settings?.include_category_buttons ?? true);
    setVariables(data.variables ?? []);
  };

  useEffect(() => {
    void load();
  }, []);

  async function addButton(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-buttons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label, url_template: urlTemplate, is_enabled: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Could not add button.");
        return;
      }
      toast.success("Button added.");
      setLabel("");
      setUrlTemplate("{SITE_URL}/videos");
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function toggleButton(button: PostButton) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-buttons", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: button.id, is_enabled: !button.is_enabled }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Toggle failed.");
        return;
      }
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(button: PostButton) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-buttons", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: button.id,
          label: draftLabel,
          url_template: draftUrl,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Update failed.");
        return;
      }
      toast.success("Button updated.");
      setEditingId(null);
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function move(button: PostButton, direction: -1 | 1) {
    const index = buttons.findIndex((b) => b.id === button.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= buttons.length) return;

    const ordered = [...buttons];
    const [item] = ordered.splice(index, 1);
    ordered.splice(target, 0, item);
    setButtons(ordered);

    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-buttons", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "reorder",
          ordered_ids: ordered.map((b) => b.id),
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Reorder failed.");
        await load();
        return;
      }
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function removeButton(button: PostButton) {
    const ok = await confirm({
      title: "Delete button?",
      description: `Remove “${button.label}” from Telegram posts?`,
      confirmLabel: "Delete",
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch(`/api/admin/telegram-buttons?id=${button.id}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Delete failed.");
        return;
      }
      toast.success("Button deleted.");
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function toggleCategories() {
    const next = !includeCategories;
    setIncludeCategories(next);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-buttons", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "settings",
          include_category_buttons: next,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Settings update failed.");
        setIncludeCategories(!next);
        return;
      }
      toast.success(next ? "Category chips enabled." : "Category chips disabled.");
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-card space-y-4">
      {dialog}
      <div>
        <h2 className="text-sm font-semibold text-zinc-100">Customize Telegram post buttons</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Build the inline keyboard sent with each auto-post. Use templates like{" "}
          <code className="text-zinc-400">{"{SITE_URL}/watch/{VIDEO_ID}"}</code> or fixed links
          like <code className="text-zinc-400">https://t.me/yourgroup</code>.
        </p>
        {variables.length > 0 && (
          <p className="mt-2 text-xs text-zinc-500">
            Variables: {variables.map((v) => (
              <code key={v} className="mr-2 text-zinc-400">
                {v}
              </code>
            ))}
          </p>
        )}
      </div>

      {loadError && <p className="admin-status text-rose-300">{loadError}</p>}

      <label className="admin-check">
        <input
          type="checkbox"
          checked={includeCategories}
          disabled={busy}
          onChange={() => void toggleCategories()}
        />
        Also append auto category chips under custom buttons
      </label>

      <form onSubmit={addButton} className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="admin-label">
            <span>Button label</span>
            <input
              className="admin-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="💬 Join Group"
              required
              maxLength={64}
            />
          </label>
          <label className="admin-label">
            <span>URL template</span>
            <input
              className="admin-input"
              value={urlTemplate}
              onChange={(e) => setUrlTemplate(e.target.value)}
              placeholder="{SITE_URL}/watch/{VIDEO_ID}"
              required
            />
          </label>
        </div>
        <div className="flex justify-end">
          <button type="submit" className="admin-btn-primary" disabled={busy}>
            <Plus size={16} />
            Add button
          </button>
        </div>
      </form>

      <section className="space-y-2">
        {buttons.length === 0 && !loadError ? (
          <p className="admin-empty">No custom buttons yet — defaults are used until you add some.</p>
        ) : (
          buttons.map((button, index) => (
            <article key={button.id} className="admin-list-row !items-start">
              <div className="min-w-0 flex-1 space-y-2">
                {editingId === button.id ? (
                  <>
                    <input
                      className="admin-input"
                      value={draftLabel}
                      onChange={(e) => setDraftLabel(e.target.value)}
                      maxLength={64}
                    />
                    <input
                      className="admin-input"
                      value={draftUrl}
                      onChange={(e) => setDraftUrl(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="admin-btn-primary"
                        disabled={busy}
                        onClick={() => void saveEdit(button)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="admin-btn-secondary"
                        disabled={busy}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="font-medium text-zinc-100">{button.label}</h3>
                    <p className="break-all text-sm text-zinc-500">
                      <code className="text-zinc-400">{button.url_template}</code>
                    </p>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="admin-check">
                  <input
                    type="checkbox"
                    checked={button.is_enabled}
                    disabled={busy}
                    onChange={() => void toggleButton(button)}
                  />
                  {button.is_enabled ? "On" : "Off"}
                </label>
                <button
                  type="button"
                  className="admin-btn-ghost"
                  disabled={busy || index === 0}
                  onClick={() => void move(button, -1)}
                  aria-label="Move up"
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  className="admin-btn-ghost"
                  disabled={busy || index === buttons.length - 1}
                  onClick={() => void move(button, 1)}
                  aria-label="Move down"
                >
                  <ArrowDown size={16} />
                </button>
                {editingId !== button.id && (
                  <button
                    type="button"
                    className="admin-btn-secondary"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(button.id);
                      setDraftLabel(button.label);
                      setDraftUrl(button.url_template);
                    }}
                  >
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  className="admin-btn-danger"
                  disabled={busy}
                  onClick={() => void removeButton(button)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
