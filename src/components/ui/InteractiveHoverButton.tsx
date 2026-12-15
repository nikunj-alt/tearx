"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface InteractiveHoverButtonProps {
  text: string;
  href?: string;
  onClick?: () => void;
  variant?: "glass" | "solid";
  icon?: React.ReactNode;
  className?: string;
}

/**
 * BhoomiX interactive pill button: at rest a frosted glass (or solid) pill;
 * on hover an expanding fill sweeps across to reveal the label + trailing arrow.
 */
export function InteractiveHoverButton({
  text,
  href,
  onClick,
  variant = "glass",
  icon,
  className = "",
}: InteractiveHoverButtonProps) {
  const solid = variant === "solid";

  const classes = cn(
    "group relative inline-flex min-h-12 cursor-pointer items-center justify-center overflow-hidden rounded-full border px-7 py-3 text-center text-[13px] font-semibold tracking-wide transition-colors duration-300",
    solid
      ? "border-white/25 bg-white text-neutral-900"
      : "border-white/30 bg-white/10 text-white backdrop-blur-xl",
    className,
  );

  const content = (
    <>
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute left-0 top-1/2 z-0 h-8 w-8 -translate-y-1/2 scale-0 rounded-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[7]",
          solid ? "bg-[#0e2b21]" : "bg-[#f3e2bd]",
        )}
      />
      <span className="relative z-10 flex items-center justify-center gap-2 transition-all duration-300 group-hover:translate-x-8 group-hover:opacity-0">
        {icon}
        <span>{text}</span>
      </span>
      <span
        className={cn(
          "absolute inset-0 z-10 flex -translate-x-8 items-center justify-center gap-2 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100",
          solid ? "text-white" : "text-[#0e2b21]",
        )}
      >
        <span>{text}</span>
        <ArrowRight className="h-4 w-4" />
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} onClick={onClick} className={classes}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={classes}>
      {content}
    </button>
  );
}
export default InteractiveHoverButton;
