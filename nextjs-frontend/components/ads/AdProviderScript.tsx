"use client";

import { useEffect, useState } from "react";
import { AdInserter, type Ad } from "./AdInserter";

export function GlobalAdScripts({ ads: initialAds }: { ads: Ad[] }) {
  const [ads, setAds] = useState(initialAds);

  useEffect(() => {
    let cancelled = false;
    const host = window.location.hostname.replace(/^www\./, "").replace(/:\d+$/, "");
    const params = new URLSearchParams({ placements: "social_bar,popunder", host });

    fetch(`/api/public/ads?${params.toString()}`)
      .then((response) => response.json())
      .then((payload) => {
        if (!cancelled && Array.isArray(payload.ads)) setAds(payload.ads);
      })
      .catch(() => {
        /* keep SSR ads */
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <AdInserter placement="social_bar" ads={ads} />
      <AdInserter placement="popunder" ads={ads} />
    </>
  );
}
