import { TELEGRAM_LINK_PROPS } from "@/lib/telegram/community";

const PLANE_PATH =
  "M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z";

/** Official Telegram mark: blue disc + white paper plane. */
export function TelegramLogoIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#229ED9" />
      <path fill="#fff" d={PLANE_PATH} />
    </svg>
  );
}

/** Paper plane only — for use on a #229ED9 background. */
function TelegramPlaneIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d={PLANE_PATH} />
    </svg>
  );
}

/** High-visibility watch-page CTA. */
export function TelegramJoinButton({ className = "" }: { className?: string }) {
  const label = "နောက်ဆုံးထွက် ဇာတ်ကားများ ကြည့်ရန် နှိပ်ပါ";
  return (
    <a
      {...TELEGRAM_LINK_PROPS}
      aria-label={label}
      className={`inline-flex h-full min-h-[3.25rem] w-full max-w-full items-center justify-center gap-2.5 rounded-xl bg-[#229ED9] px-4 py-3 text-center text-sm font-semibold leading-snug text-white shadow-lg shadow-[#229ED9]/30 transition duration-200 hover:-translate-y-0.5 hover:bg-[#1b8fc7] hover:shadow-xl hover:shadow-[#229ED9]/40 sm:px-5 sm:text-base ${className}`}
    >
      <TelegramPlaneIcon className="h-5 w-5 shrink-0" />
      <span>{label}</span>
    </a>
  );
}

/** Compact icon for navbar and footer social rows. */
export function TelegramIconLink({
  className = "",
  label = "Telegram",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <a
      {...TELEGRAM_LINK_PROPS}
      aria-label={label}
      title={label}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition duration-200 hover:bg-[#229ED9]/15 hover:scale-105 ${className}`}
    >
      <TelegramLogoIcon className="h-6 w-6" />
    </a>
  );
}

/** Mobile-only floating join button. */
export function TelegramFab() {
  return (
    <a
      {...TELEGRAM_LINK_PROPS}
      aria-label="Join Telegram Channel"
      className="md:hidden fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#229ED9] text-white shadow-lg shadow-[#229ED9]/45 transition duration-200 hover:scale-105 hover:bg-[#1b8fc7]"
    >
      <TelegramPlaneIcon className="h-7 w-7" />
    </a>
  );
}
