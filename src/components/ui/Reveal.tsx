"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";

/** Scroll reveal, once. Server HTML and no-JS stay fully visible: the
 *  hidden state is only armed after mount, only for content still below
 *  the viewport, and never under prefers-reduced-motion. Transform and
 *  opacity only, so nothing shifts layout. */
export default function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  /** Stagger in seconds, as callers already pass it (i * 0.08). */
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already seen
    el.classList.add("reveal-armed");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        el.classList.remove("reveal-armed");
        el.classList.add("reveal-in");
        io.disconnect();
      },
      { rootMargin: "0px 0px -80px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={className}
      style={delay ? ({ "--reveal-delay": `${Math.round(delay * 1000)}ms` } as React.CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

/**
 * Word-by-word reveal for display headlines. Each word rises and unblurs on a
 * stagger — adapted from BhoomiX for TeaRX editorial headlines.
 */
export function RevealWords({
  text,
  className = "",
  delay = 0,
  stagger = 0.09,
  immediate = false,
}: {
  text: string;
  className?: string;
  delay?: number;
  stagger?: number;
  immediate?: boolean;
}) {
  const lines = text.split("\n");
  let index = 0;

  return (
    <span className={className}>
      {lines.map((line, li) => (
        <span key={li} className="block overflow-hidden">
          {line.split(" ").filter(Boolean).map((word) => {
            const i = index++;
            return (
              <motion.span
                key={`${li}-${i}`}
                className="inline-block"
                initial={{ opacity: 0, y: "0.45em", filter: "blur(8px)" }}
                {...(immediate
                  ? { animate: { opacity: 1, y: 0, filter: "blur(0px)" } }
                  : {
                      whileInView: { opacity: 1, y: 0, filter: "blur(0px)" },
                      viewport: { once: true },
                    })}
                transition={{
                  duration: 0.9,
                  delay: delay + i * stagger,
                  ease: [0.16, 1, 0.3, 1],
                }}
              >
                {word}
                {"\u00A0"}
              </motion.span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
