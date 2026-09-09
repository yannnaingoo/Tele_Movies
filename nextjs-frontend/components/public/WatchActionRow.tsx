"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { TelegramJoinButton } from "@/components/public/TelegramCommunity";
import { resolveDownloadSmartlink } from "@/lib/ads/domainSmartlink";

type Props = {
  /** Host from the incoming request (SSR). Refined on the client from location.hostname. */
  hostname?: string | null;
  /** Domain-resolved DB smartlink (host first, then `default`). */
  fallbackUrl?: string | null;
};

const DOWNLOAD_LABEL = "ဗီဒီယို ဒေါင်းလုဒ် ရယူရန်";

export function WatchActionRow({ hostname, fallbackUrl }: Props) {
  const [smartlinkUrl, setSmartlinkUrl] = useState(
    () => fallbackUrl || resolveDownloadSmartlink(hostname) || null,
  );

  useEffect(() => {
    const fromHost = resolveDownloadSmartlink(window.location.hostname);
    setSmartlinkUrl(fallbackUrl || fromHost || null);
  }, [fallbackUrl]);

  return (
    <div className={`grid grid-cols-1 gap-3 ${smartlinkUrl ? "sm:grid-cols-2" : ""}`}>
      <TelegramJoinButton />
      {smartlinkUrl ? (
        <a
          href={smartlinkUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={DOWNLOAD_LABEL}
          className="watch-cta-download"
        >
          <Download className="h-5 w-5 shrink-0" aria-hidden="true" strokeWidth={2.25} />
          <span>{DOWNLOAD_LABEL}</span>
        </a>
      ) : null}
    </div>
  );
}
