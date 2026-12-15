"use client";

import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DepthCardProps {
  children: ReactNode;
  /** Maximum tilt in degrees at the edge of the card. */
  maxTilt?: number;
  /** Distance of the viewer from the surface. Lower exaggerates the effect. */
  perspective?: number;
  /** Forward Z lift applied while hovered, in px. */
  lift?: number;
  /** Enable warm radial cursor spotlight and border ring on hover. */
  spotlight?: boolean;
  className?: string;
  /** Extra classes for the inner tilting plane. */
  innerClassName?: string;
}

/**
 * BhoomiX-style perspective depth card: tilts smoothly toward the cursor,
 * lifts forward in 3D space on hover, and projects a subtle warm spotlight +
 * border highlight right under the pointer without causing React re-renders
 * on pointermove.
 */
export default function DepthCard({
  children,
  maxTilt = 9,
  perspective = 900,
  lift = 10,
  spotlight = true,
  className,
  innerClassName,
}: DepthCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--tilt-x", `${(-py * maxTilt).toFixed(2)}deg`);
    el.style.setProperty("--tilt-y", `${(px * maxTilt).toFixed(2)}deg`);
    el.style.setProperty("--glare-x", `${((px + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--glare-y", `${((py + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--mx", `${(e.clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty("--my", `${(e.clientY - rect.top).toFixed(1)}px`);
  };

  const reset = () => {
    const el = ref.current;
    setHovered(false);
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
  };

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") setHovered(true);
      }}
      onPointerLeave={reset}
      className={cn("group/depth relative", className)}
      style={{ perspective: `${perspective}px` }}
    >
      <div
        className={cn(
          "relative h-full w-full transition-transform duration-300 ease-out will-change-transform",
          "[transform-style:preserve-3d] motion-reduce:!transform-none",
          innerClassName,
        )}
        style={{
          transform: hovered
            ? `rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg)) translateZ(${lift}px)`
            : "rotateX(0deg) rotateY(0deg) translateZ(0)",
        }}
      >
        {children}

        {spotlight && (
          <>
            {/* Face spotlight tracking the pointer */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/depth:opacity-100 motion-reduce:hidden"
              style={{
                background:
                  "radial-gradient(280px circle at var(--glare-x, 50%) var(--glare-y, 50%), rgba(243, 226, 189, 0.22), rgba(23, 107, 82, 0.08) 45%, transparent 72%)",
                transform: "translateZ(2px)",
              }}
            />
            {/* Glowing edge highlight under the pointer */}
            <span
              aria-hidden="true"
              className="depth-border-glow pointer-events-none absolute inset-0 z-20 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/depth:opacity-100 motion-reduce:hidden"
            />
          </>
        )}
      </div>
    </div>
  );
}
