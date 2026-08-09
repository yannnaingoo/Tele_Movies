"use client";
import { useEffect, useRef } from "react";
type Props = { code: string; id: string };
export function AdSlot({ code, id }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!ref.current) return; ref.current.innerHTML = code; for (const old of Array.from(ref.current.querySelectorAll("script"))) { const script = document.createElement("script"); for (const attr of Array.from(old.attributes)) script.setAttribute(attr.name, attr.value); script.text = old.text; old.replaceWith(script); } }, [code]);
  return <div id={`ad-${id}`} className="overflow-hidden" ref={ref} />;
}
