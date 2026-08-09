"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

export type ConfirmOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type InternalState = ConfirmOptions & {
  open: boolean;
  busy: boolean;
};

const closed: InternalState = {
  open: false,
  busy: false,
  title: "",
  description: "",
};

export function useConfirmDialog() {
  const [state, setState] = useState<InternalState>(closed);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setState({
        open: true,
        busy: false,
        title: options.title,
        description: options.description,
        confirmLabel: options.confirmLabel,
        cancelLabel: options.cancelLabel,
        danger: options.danger ?? true,
      });
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setState(closed);
  }, []);

  const setBusy = useCallback((busy: boolean) => {
    setState((prev) => (prev.open ? { ...prev, busy } : prev));
  }, []);

  const dialog = (
    <ConfirmDialog
      open={state.open}
      busy={state.busy}
      title={state.title}
      description={state.description}
      confirmLabel={state.confirmLabel}
      cancelLabel={state.cancelLabel}
      danger={state.danger}
      onCancel={() => settle(false)}
      onConfirm={() => settle(true)}
    />
  );

  return { confirm, dialog, setBusy };
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="admin-card w-full max-w-md space-y-4 border-zinc-700 bg-zinc-950 shadow-2xl shadow-black/50">
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
              danger
                ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30"
                : "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/30"
            }`}
          >
            <AlertTriangle size={18} />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 id="confirm-dialog-title" className="text-lg font-semibold text-zinc-50">
              {title}
            </h2>
            <div className="text-sm leading-relaxed text-zinc-400">{description}</div>
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <button type="button" className="admin-btn-secondary w-full sm:w-auto" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${danger ? "admin-btn-danger" : "admin-btn-primary"} w-full sm:w-auto`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
