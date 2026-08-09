"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

const STORAGE_KEY = "vpn_notice_ack";

type Props = {
  children: ReactNode;
};

/**
 * Blocks first watch-page interaction until the user acknowledges the VPN notice.
 * Shown once per browser session (sessionStorage).
 */
export function VpnNoticeGate({ children }: Props) {
  const [hydrated, setHydrated] = useState(false);
  const [acked, setAcked] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      setAcked(sessionStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setAcked(false);
    }
    setHydrated(true);
  }, []);

  const acknowledge = useCallback(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* private mode — still unlock this page */
    }
    setAcked(true);
    setOpen(false);

    // Resume a native <video> if present under the gate.
    requestAnimationFrame(() => {
      const video = document.querySelector<HTMLVideoElement>(
        ".vpn-notice-player-shell video",
      );
      if (!video) return;
      video.muted = false;
      void video.play().catch(() => {
        /* autoplay policies may still require a follow-up click */
      });
    });
  }, []);

  const blocked = hydrated && !acked;

  return (
    <>
      <div className="vpn-notice-player-shell relative w-full overflow-hidden rounded-xl">
        {children}
        {blocked ? (
          <button
            type="button"
            aria-label="Show VPN notice"
            className="absolute inset-0 z-40 cursor-pointer border-0 bg-transparent p-0"
            style={{ touchAction: "manipulation" }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const video = document.querySelector<HTMLVideoElement>(
                ".vpn-notice-player-shell video",
              );
              video?.pause();
              setOpen(true);
            }}
          />
        ) : null}
      </div>

      {open && blocked ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vpn-notice-title"
        >
          {/* Backdrop — clicks do NOT dismiss */}
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-md"
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-md rounded-2xl border border-zinc-700/80 bg-[#141414] px-6 py-7 text-center shadow-2xl shadow-black/60">
            <h2
              id="vpn-notice-title"
              className="text-xl font-bold tracking-wide text-white sm:text-2xl"
            >
              🚨 VPN ပိတ်ပါ 🚨
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-zinc-200 sm:text-base">
              ဗီဒီယိုကြည့်မရပါက VPN ပိတ်ထားရန်လိုအပ်ပါသည်။
            </p>
            <button
              type="button"
              onClick={acknowledge}
              className="mt-7 w-full rounded-lg bg-[#ff7a00] px-4 py-3.5 text-base font-bold text-black transition hover:bg-[#ff8c1a] active:scale-[0.99]"
            >
              VPN ပိတ်ပြီးပါက နှိပ်ပါ
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
