"use client";

import { Toaster } from "sonner";

export function AdminToaster() {
  return (
    <Toaster
      theme="dark"
      position="top-right"
      closeButton
      richColors
      toastOptions={{
        classNames: {
          toast:
            "border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-xl shadow-black/40",
          title: "text-zinc-100",
          description: "text-zinc-400",
          actionButton: "bg-rose-700 text-white",
          cancelButton: "bg-zinc-800 text-zinc-200",
          closeButton: "border-zinc-700 bg-zinc-900 text-zinc-300",
        },
      }}
    />
  );
}
