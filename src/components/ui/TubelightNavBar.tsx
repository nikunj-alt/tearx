"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TubelightNavItem {
  name: string;
  url: string;
  icon: LucideIcon;
}

/**
 * Route-aware "tubelight" glowing pill navigation bar adapted from BhoomiX
 * with TeaRX's chai-gold filament glow.
 */
export function TubelightNavBar({
  items,
  className,
}: {
  items: TubelightNavItem[];
  className?: string;
}) {
  const pathname = usePathname() || "/";

  const activeUrl =
    items
      .filter((i) => (i.url === "/" ? pathname === "/" : pathname === i.url || pathname.startsWith(`${i.url}/`)))
      .sort((a, b) => b.url.length - a.url.length)[0]?.url ?? null;

  return (
    <nav
      aria-label="Quick navigation"
      className={cn(
        "inline-flex items-center gap-1 rounded-full border p-1 backdrop-blur-2xl",
        "border-black/10 bg-white/80 shadow-[0_8px_32px_-8px_rgba(16,29,23,0.18),inset_0_1px_0_rgba(255,255,255,0.9)]",
        "dark:border-white/15 dark:bg-[#0c2119]/75 dark:shadow-[0_10px_34px_-10px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.18)]",
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeUrl === item.url;

        return (
          <Link
            key={item.url}
            href={item.url}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative cursor-pointer rounded-full px-4 py-2 text-sm font-semibold transition-colors sm:px-5",
              isActive
                ? "text-leaf-deep dark:text-[#f3e2bd]"
                : "text-stone hover:text-soil dark:text-white/65 dark:hover:text-white",
            )}
          >
            <span className="relative z-10 hidden items-center gap-2 md:inline-flex">
              <Icon size={15} strokeWidth={2.2} />
              <span>{item.name}</span>
            </span>
            <span className="relative z-10 md:hidden">
              <Icon size={18} strokeWidth={2.2} />
            </span>

            {isActive && (
              <motion.span
                layoutId="tearx-tubelight"
                className="absolute inset-0 z-0 rounded-full bg-leaf-deep/10 dark:bg-white/12"
                initial={false}
                transition={{ type: "spring", stiffness: 320, damping: 32 }}
              >
                <span className="absolute -top-[3px] left-1/2 h-[3px] w-9 -translate-x-1/2 rounded-full bg-[#c99730]">
                  <span className="absolute -left-3 -top-2 h-6 w-14 rounded-full bg-[#c99730]/45 blur-md" />
                  <span className="absolute -top-1 h-5 w-9 rounded-full bg-[#f3e2bd]/35 blur-md" />
                </span>
              </motion.span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export default TubelightNavBar;
