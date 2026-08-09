"use client";

import { useEffect, useMemo, useState } from "react";
import { Pencil, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { ListControls, useClientPagination } from "@/components/admin/ListControls";
import {
  DEFAULT_SMARTLINK_CLICKS,
  MAX_SMARTLINK_CLICKS,
  MIN_SMARTLINK_CLICKS,
} from "@/lib/ads/smartlink";

type Ad = {
  id: string;
  placement: string;
  code: string;
  enabled: boolean;
  display_order: number;
  click_threshold?: number | null;
};

const placements = [
  "above_player",
  "below_player",
  "sidebar",
  "social_bar",
  "popunder",
  "smartlink",
];

const emptyForm: Partial<Ad> = {
  placement: "above_player",
  enabled: true,
  display_order: 0,
  code: "",
  click_threshold: DEFAULT_SMARTLINK_CLICKS,
};

export default function AdsManager() {
  const [ads, setAds] = useState<Ad[]>([]);
  const [form, setForm] = useState<Partial<Ad>>(emptyForm);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/ads");
    const data = await response.json();
    if (data.error) toast.error(String(data.error));
    setAds(data.data ?? []);
  };

  useEffect(() => {
    void load();
  }, []);

  const pagination = useClientPagination(ads, {
    pageSize: 10,
    query,
    filter: (ad, q) =>
      ad.placement.toLowerCase().includes(q) ||
      ad.code.toLowerCase().includes(q) ||
      String(ad.display_order).includes(q),
  });

  const pageItems = useMemo(() => pagination.slice(page), [pagination, page]);

  useEffect(() => {
    if (page > pagination.pageCount) setPage(pagination.pageCount);
  }, [page, pagination.pageCount]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const payload = {
      ...form,
      click_threshold:
        form.placement === "smartlink"
          ? Number(form.click_threshold ?? DEFAULT_SMARTLINK_CLICKS)
          : DEFAULT_SMARTLINK_CLICKS,
    };
    const response = await fetch("/api/admin/ads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok || data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not save ad slot.");
      return;
    }
    toast.success(form.id ? "Ad slot updated." : "Ad slot saved.");
    setForm(emptyForm);
    void load();
  }

  async function remove(ad: Ad) {
    const ok = await confirm({
      title: "Delete ad slot?",
      description: `Remove the “${ad.placement}” slot (order ${ad.display_order})? This cannot be undone.`,
      confirmLabel: "Delete slot",
    });
    if (!ok) return;

    setBusyId(ad.id);
    try {
      const response = await fetch("/api/admin/ads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: ad.id, delete: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Delete failed.");
        return;
      }
      toast.success("Ad slot deleted.");
      if (form.id === ad.id) setForm(emptyForm);
      void load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Manage reviewed ad snippets and placements across the player and site chrome.
      </p>

      <form onSubmit={save} className="admin-card grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="admin-label">
            Placement
            <select
              className="admin-select"
              value={form.placement}
              onChange={(e) =>
                setForm({
                  ...form,
                  placement: e.target.value,
                  click_threshold:
                    e.target.value === "smartlink"
                      ? form.click_threshold ?? DEFAULT_SMARTLINK_CLICKS
                      : form.click_threshold,
                })
              }
            >
              {placements.map((placement) => (
                <option key={placement} value={placement}>
                  {placement}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-label">
            Display order
            <input
              className="admin-input"
              type="number"
              value={form.display_order ?? 0}
              onChange={(e) => setForm({ ...form, display_order: Number(e.target.value) })}
            />
          </label>
        </div>

        {form.placement === "smartlink" && (
          <label className="admin-label">
            Smartlink click threshold
            <select
              className="admin-select max-w-xs"
              value={form.click_threshold ?? DEFAULT_SMARTLINK_CLICKS}
              onChange={(e) => setForm({ ...form, click_threshold: Number(e.target.value) })}
            >
              {[3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} clicks before unlocking player
                </option>
              ))}
              {Array.from({ length: MAX_SMARTLINK_CLICKS }, (_, i) => i + MIN_SMARTLINK_CLICKS)
                .filter((n) => ![3, 4, 5].includes(n))
                .map((n) => (
                  <option key={n} value={n}>
                    {n} clicks
                  </option>
                ))}
            </select>
            <span className="mt-1 block text-xs text-zinc-500">
              Invisible overlay opens the smartlink URL in a new tab on each click until this count is
              reached, then the video player unlocks.
            </span>
          </label>
        )}

        <label className="admin-label">
          {form.placement === "smartlink" ? "Smartlink URL" : "Snippet code"}
          <textarea
            className="admin-textarea min-h-36 font-mono text-xs"
            placeholder={
              form.placement === "smartlink"
                ? "https://your-adsterra-smartlink.example/..."
                : "Reviewed Adsterra snippet"
            }
            value={form.code ?? ""}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
          />
        </label>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={Boolean(form.enabled)}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          />
          Enabled
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button className="admin-btn-primary" type="submit">
            <Save size={16} />
            {form.id ? "Update slot" : "Save slot"}
          </button>
          {form.id && (
            <button type="button" className="admin-btn-secondary" onClick={() => setForm(emptyForm)}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">Ad slots</h2>
        <ListControls
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search placement or snippet…"
          page={page}
          pageCount={pagination.pageCount}
          total={pagination.total}
          onPageChange={setPage}
        />
        {pagination.total === 0 ? (
          <p className="admin-empty">
            {ads.length === 0 ? "No ad slots configured yet." : "No ads match your search."}
          </p>
        ) : (
          pageItems.map((ad) => (
            <div key={ad.id} className="admin-list-row">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setForm(ad)}>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-zinc-100">{ad.placement}</b>
                  {ad.enabled ? (
                    <span className="admin-badge-success">Enabled</span>
                  ) : (
                    <span className="admin-badge-muted">Disabled</span>
                  )}
                </div>
                <p className="mt-1 text-sm text-zinc-500">
                  Order {ad.display_order}
                  {ad.placement === "smartlink"
                    ? ` · ${ad.click_threshold ?? DEFAULT_SMARTLINK_CLICKS} unlock clicks`
                    : ""}
                </p>
              </button>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="admin-btn-secondary" onClick={() => setForm(ad)}>
                  <Pencil size={16} />
                  Edit
                </button>
                <button
                  type="button"
                  className="admin-btn-danger"
                  disabled={busyId === ad.id}
                  onClick={() => void remove(ad)}
                >
                  <Trash2 size={16} />
                  {busyId === ad.id ? "Deleting…" : "Delete"}
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
