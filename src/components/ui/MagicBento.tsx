"use client";

import { useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BentoItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  image: string;
  badge?: string;
}

const SPANS = [
  "md:col-span-2 md:row-span-2",
  "md:col-span-1 md:row-span-1",
  "md:col-span-1 md:row-span-1",
  "md:col-span-1 md:row-span-2",
  "md:col-span-2 md:row-span-1",
  "md:col-span-1 md:row-span-1",
];

function BentoCard({ item, span }: { item: BentoItem; span: string }) {
  const ref = useRef<HTMLAnchorElement>(null);

  const onMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
    el.style.setProperty("--rx", `${((0.5 - py) * 9).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((px - 0.5) * 9).toFixed(2)}deg`);
  };

  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };

  return (
    <Link
      ref={ref}
      href={item.url}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={cn("bento-card group relative block overflow-hidden rounded-[26px] text-left", span)}
      style={{
        transform: "perspective(900px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))",
        transformStyle: "preserve-3d",
      }}
    >
      <Image
        src={item.image}
        alt={item.title}
        fill
        sizes="(max-width: 768px) 100vw, 50vw"
        className="object-cover transition-transform duration-[1400ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.07]"
      />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07140f]/90 via-[#07140f]/30 to-transparent" />
      <span className="bento-spot pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100" />

      <span
        className="relative z-10 flex h-full min-h-[230px] flex-col justify-between p-5"
        style={{ transform: "translateZ(38px)" }}
      >
        <span>
          {item.badge && (
            <span className="inline-block rounded-full border border-[#f3e2bd]/30 bg-[#0e2b21]/80 px-3 py-1 text-[11px] font-semibold text-[#f3e2bd] backdrop-blur-md">
              {item.badge}
            </span>
          )}
        </span>
        <span className="flex items-end justify-between gap-3">
          <span className="min-w-0">
            <span
              className="block truncate text-lg font-medium text-white md:text-xl"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              {item.title}
            </span>
            <span className="mt-1 block max-h-0 overflow-hidden text-sm leading-relaxed text-white/75 opacity-0 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:max-h-24 group-hover:opacity-100">
              {item.summary}
            </span>
          </span>
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur-md transition-all duration-500 group-hover:rotate-45 group-hover:border-white/70 group-hover:bg-white group-hover:text-neutral-900">
            <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
          </span>
        </span>
      </span>
    </Link>
  );
}

/**
 * BhoomiX Magic Bento grid: border lights up on pointer proximity,
 * spotlight follows the cursor across the face, and cards tilt in 3D.
 */
export default function MagicBento({
  items,
  proximity = 380,
  className = "",
}: {
  items: BentoItem[];
  proximity?: number;
  className?: string;
}) {
  const gridRef = useRef<HTMLDivElement>(null);

  const onPointer = useCallback(
    (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const grid = gridRef.current;
      if (!grid) return;
      for (const el of Array.from(grid.children) as HTMLElement[]) {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = Math.max(Math.abs(e.clientX - cx) - r.width / 2, 0);
        const dy = Math.max(Math.abs(e.clientY - cy) - r.height / 2, 0);
        const dist = Math.hypot(dx, dy);
        const intensity = Math.max(0, 1 - dist / proximity);
        el.style.setProperty("--glow", intensity.toFixed(3));
        el.style.setProperty("--gx", `${e.clientX - r.left}px`);
        el.style.setProperty("--gy", `${e.clientY - r.top}px`);
      }
    },
    [proximity],
  );

  useEffect(() => {
    window.addEventListener("pointermove", onPointer, { passive: true });
    return () => window.removeEventListener("pointermove", onPointer);
  }, [onPointer]);

  return (
    <div ref={gridRef} className={cn("grid auto-rows-[230px] grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3", className)}>
      {items.map((item, i) => (
        <BentoCard key={item.id} item={item} span={SPANS[i % SPANS.length]} />
      ))}
    </div>
  );
}
export { MagicBento };
