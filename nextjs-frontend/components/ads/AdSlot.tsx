"use client";

import { useEffect, useRef } from "react";

type Props = { code: string; id: string };

export function AdSlot({ code, id }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;

    const container = ref.current;

    // Parse the HTML and extract elements
    const temp = document.createElement("div");
    temp.innerHTML = code;

    // Process all child nodes (elements and text)
    const processNode = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;

        if (el.tagName.toLowerCase() === "script") {
          const script = document.createElement("script");

          // Copy all attributes
          for (const attr of Array.from(el.attributes)) {
            script.setAttribute(attr.name, attr.value);
          }

          // Copy inline content (like atOptions)
          if (el.textContent) {
            script.textContent = el.textContent;
          }

          container.appendChild(script);
        } else {
          // Non-script elements (divs, etc.) - clone and append
          const clone = document.importNode(el, true);
          container.appendChild(clone);
        }
      }
    };

    // Process all nodes in order to maintain DOM structure
    Array.from(temp.childNodes).forEach(processNode);

    // Cleanup on unmount
    return () => {
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
    };
  }, [code, id]);

  return <div id={`ad-${id}`} className="overflow-hidden" ref={ref} />;
}
