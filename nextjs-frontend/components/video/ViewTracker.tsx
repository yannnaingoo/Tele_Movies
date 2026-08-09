"use client";
import { useEffect } from "react";
export function ViewTracker({ id }: { id: string }) { useEffect(() => { fetch("/api/analytics/view", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => undefined); }, [id]); return null; }
