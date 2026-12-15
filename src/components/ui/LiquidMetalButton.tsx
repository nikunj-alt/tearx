"use client";

import { useState, useRef, type ReactNode } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { LiquidMetalShader } from "@/components/ui/liquid-metal-shader";

interface LiquidMetalButtonProps {
  label: string;
  href?: string;
  onClick?: () => void;
  width?: number;
  icon?: ReactNode;
}

/**
 * BhoomiX-style WebGL liquid-metal CTA button powered by TeaRX's own
 * LiquidMetalShader, re-tuned in deep chai-green and warm chai-gold.
 */
export function LiquidMetalButton({
  label,
  href,
  onClick,
  width = 186,
  icon,
}: LiquidMetalButtonProps) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [ripples, setRipples] = useState<Array<{ x: number; y: number; id: number }>>([]);
  const btnRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  const triggerRipple = (clientX: number, clientY: number) => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const id = nextId.current++;
    setRipples((prev) => [...prev, { x: clientX - rect.left, y: clientY - rect.top, id }]);
    setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== id)), 550);
  };

  const inner = (
    <div
      ref={btnRef}
      style={{
        position: "relative",
        width,
        height: 48,
        borderRadius: 9999,
        overflow: "hidden",
        transform: pressed ? "translateY(1px) scale(0.97)" : hovered ? "translateY(-1px) scale(1.02)" : "none",
        transition: "transform 280ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 280ms ease",
        boxShadow: hovered
          ? "0 14px 32px -10px rgba(201,151,48,0.45), 0 0 0 1px rgba(243,226,189,0.55)"
          : "0 10px 24px -10px rgba(0,0,0,0.6), 0 0 0 1px rgba(243,226,189,0.3)",
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPressed(false);
      }}
      onMouseDown={(e) => {
        setPressed(true);
        triggerRipple(e.clientX, e.clientY);
      }}
      onMouseUp={() => setPressed(false)}
      className="cursor-pointer select-none"
    >
      <span
        aria-hidden
        style={{ position: "absolute", inset: 0 }}
        className="pointer-events-none overflow-hidden rounded-full"
      >
        <LiquidMetalShader
          className="h-full w-full"
          baseColor="#0d2a20"
          metalColor="#4c9f80"
          highlightColor="#fff3d1"
          speed={hovered ? 1.25 : 0.75}
          distortion={0.7}
        />
      </span>
      <span
        aria-hidden
        style={{ position: "absolute", inset: 2.5 }}
        className="pointer-events-none z-10 rounded-full bg-gradient-to-b from-[#103024]/92 via-[#0c261d]/90 to-[#071812]/96 shadow-[inset_0_1px_0_rgba(243,226,189,0.22)]"
      />
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden
          style={{ left: r.x, top: r.y }}
          className="pointer-events-none absolute z-10 h-8 w-8 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-[#f3e2bd]/35"
        />
      ))}
      <span
        style={{ position: "absolute", inset: 0 }}
        className="pointer-events-none z-20 flex items-center justify-center gap-2 px-5 text-[13px] font-semibold tracking-wide text-[#f3e2bd] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
      >
        {icon ?? <Sparkles className="h-3.5 w-3.5 text-[#c99730]" />}
        <span>{label}</span>
      </span>
    </div>
  );

  if (href) {
    return (
      <Link href={href} onClick={onClick} className="inline-block">
        {inner}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className="inline-block bg-transparent p-0 border-0">
      {inner}
    </button>
  );
}
export default LiquidMetalButton;
