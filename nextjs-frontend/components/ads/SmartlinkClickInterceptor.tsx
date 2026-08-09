"use client";

import { useCallback, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { SmartlinkConfig } from "@/lib/ads/smartlink";

type Props = {
  config: SmartlinkConfig;
};

/**
 * Invisible full-player overlay that opens the Adsterra smartlink in a new tab
 * for the first N clicks, then unlocks normal player interaction.
 */
export function SmartlinkClickInterceptor({ config }: Props) {
  const [clickCount, setClickCount] = useState(0);
  const unlocked = clickCount >= config.clickThreshold;

  const onIntercept = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (unlocked) return;
      event.preventDefault();
      event.stopPropagation();

      try {
        window.open(config.url, "_blank", "noopener,noreferrer");
      } catch {
        // Popup blockers may reject; still count the click so UX progresses.
      }
      setClickCount((n) => n + 1);
    },
    [config.url, unlocked],
  );

  if (unlocked) return null;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Continue to video"
      className="absolute inset-0 z-30 cursor-pointer bg-transparent"
      style={{ touchAction: "manipulation" }}
      onClick={onIntercept}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onIntercept(event as unknown as MouseEvent<HTMLDivElement>);
        }
      }}
    />
  );
}
