"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Subtle diagonal glare sweep on hover (adapted from BhoomiX's GlareHover).
 */
export function GlareHover({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("group/glare relative overflow-hidden", className)}>
      {children}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/glare:translate-x-full"
      />
    </div>
  );
}
export default GlareHover;
