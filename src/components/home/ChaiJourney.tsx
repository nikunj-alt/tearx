"use client";

/* Original TeaRX scroll journey: used leaves fall, are collected, made,
   become products, return as worth. Five chapters synced to scroll
   progress over a lightweight canvas of falling leaves + steam.
   Reduced motion / no canvas: chapters render as a plain list. */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Terrain } from "@lucasmarkes/hairline/react";
import SplitText from "@/components/reactbits/SplitText";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

const CHAPTERS = [
  { title: "The last sip", body: "Chai is finished. The leaves are usually thrown away.", img: "/products/spoon-bookmark.jpg", alt: "Spoon Bookmark" },
  { title: "Collected, not bought", body: "Vendors keep the used chai patti instead of binning it. We collect it.", img: "/products/tea-soil-pots.jpg", alt: "Tea-Soil Seedling Pots" },
  { title: "Made by hand", body: "Used leaves, rice flour, neem and gond. Four ingredients, pressed and dried.", img: "/products/leaf-coaster-set.jpg", alt: "Leaf Coaster Set" },
  { title: "Things you keep", body: "Coasters, notebooks, pen stands and more, from ₹25 to ₹199.", img: "/products/leaf-pen-stand.jpg", alt: "Leaf Pen Stand" },
  { title: "Worth comes back", body: "10% of income is one shared pool for the vendors who supplied the leaves.", img: "/products/leaf-notebook.jpg", alt: "Leaf Notebook" },
];

export default function ChaiJourney() {
  const ref = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setStill(true); return; }
    const el = ref.current, canvas = canvasRef.current;
    if (!el || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setStill(true); return; }
    let raf = 0, progress = 0, visible = true, lastActive = -1;
    const resize = () => { canvas.width = canvas.offsetWidth; canvas.height = canvas.offsetHeight; };
    resize(); window.addEventListener("resize", resize);
    const leaves = Array.from({ length: 28 }, (_, i) => ({
      x: (i * 37 % 100) / 100, y: (i * 53 % 100) / 100,
      s: 3 + (i % 5), r: i * 0.7, v: 0.15 + (i % 4) * 0.08,
    }));
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      progress = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      const next = Math.min(4, Math.floor(progress * 5));
      if (next !== lastActive) { lastActive = next; setActive(next); }
    };
    const draw = (t: number) => {
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      for (const l of leaves) {
        const y = ((l.y + progress * l.v + t / 90000 * l.v) % 1) * h;
        const x = l.x * w + Math.sin(t / 1600 + l.r) * 14;
        ctx.save(); ctx.translate(x, y); ctx.rotate(l.r + progress * 2);
        ctx.fillStyle = progress > 0.75 ? "rgba(220,173,85,0.75)" : "rgba(110,231,183,0.55)";
        ctx.beginPath(); ctx.ellipse(0, 0, l.s, l.s * 0.45, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      if (visible && !document.hidden) raf = requestAnimationFrame(draw); else raf = 0;
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(draw); });
    io.observe(el);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    raf = requestAnimationFrame(draw);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", resize); io.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  const chapter = CHAPTERS[active];
  return (
    <section ref={ref} aria-label="From used chai leaves to worth" className="relative bg-oat">
      <div className={still ? "py-20" : "relative h-[280vh]"}>
        <div className={still ? "" : "sticky top-0 flex min-h-screen flex-col justify-center overflow-hidden py-20"}>
          <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
          <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
            <SplitText text="From used leaves to worth" tag="h2" splitType="words" className="font-display text-3xl font-bold text-soil sm:text-5xl" />
            <div className="mt-10 grid items-center gap-8 lg:grid-cols-2">
              <SpotlightCard spotlightColor="rgba(220,173,85,0.35)" className="glass-strong overflow-hidden rounded-[18px] p-3">
                <div className="relative aspect-[4/3] overflow-hidden rounded-[10px]">
                  <Image key={chapter.img} src={chapter.img} alt={chapter.alt} fill className="object-cover" sizes="(max-width:1024px) 100vw, 50vw" />
                </div>
              </SpotlightCard>
              <div>
                <ol className="space-y-3">
                  {CHAPTERS.map((c, i) => (
                    <li key={c.title} className="journey-chapter" style={{ opacity: still || i === active ? 1 : 0.38, transform: !still && i === active ? "translateX(6px)" : "none" }}>
                      <button type="button" onClick={() => setActive(i)} aria-current={i === active} className="text-left">
                        <span className="font-mono text-xs text-[var(--tea-ink)]">{String(i + 1).padStart(2, "0")}</span>{" "}
                        <span className="font-display text-xl font-semibold text-soil">{c.title}</span>
                        {(still || i === active) && <span className="mt-1 block max-w-[52ch] text-sm leading-relaxed text-moss">{c.body}</span>}
                      </button>
                    </li>
                  ))}
                </ol>
                <div className="mt-8 max-w-sm" aria-hidden>
                  <Terrain intensity={0.55} label="Tea fields as rising pillars" />
                </div>
                <Link href="/process" className="mt-6 inline-block border-b-2 border-tea/60 pb-0.5 text-sm font-semibold text-[var(--tea-ink)]">See the full process</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
