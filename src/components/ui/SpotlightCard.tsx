"use client";

import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Interactive pointer-spotlight card adapted from BhoomiX's SpotlightCard & DepthCard.
 */
export function SpotlightCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      className={cn(
        "spot-card relative overflow-hidden rounded-3xl border border-black/5 bg-white/75 backdrop-blur-xl transition-all duration-300 dark:border-white/12 dark:bg-[#0d2119]/75",
        className,
      )}
    >
      {children}
    </div>
  );
}
export default SpotlightCard;
