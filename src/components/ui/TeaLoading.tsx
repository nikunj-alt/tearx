import Image from "next/image";
import TeaSceneParallax from "@/components/ui/TeaSceneParallax";

/**
 * TeaRX waiting, written fresh: a calm deep tea-green photo backdrop that
 * drifts opposite the pointer, the small dinosaur emblem, and two outlined
 * rounded shapes — chai gold and cream — chasing each other around four
 * corners, stretching into a bar along each edge before gathering themselves.
 *
 * This is only ever a real loading state. It appears while a session is
 * being checked, a route is streaming in, or page data is genuinely on
 * its way, and it leaves the moment that work finishes. There is no
 * timer here and nothing to wait out. Catalogue skeletons stay
 * skeletons, because a shopper is better served by the shape of the
 * products than by a brand moment.
 */
export default function TeaLoading({
  label = "Loading… / लोड हो रहा है…",
  className = "min-h-[70vh]",
}: {
  /** The page's own existing loading words, or the bilingual default. */
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative flex flex-col items-center justify-center gap-7 overflow-hidden bg-[#0e2b21] px-6 py-16 ${className}`}
    >
      <TeaSceneParallax />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-7 bg-cover bg-center opacity-45 will-change-transform"
        style={{
          backgroundImage: "url('/images/mountain_sunset.jpg')",
          transform: "scale(1.04) translate3d(var(--tea-scene-x, 0px), var(--tea-scene-y, 0px), 0)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,33,25,0.78)_0%,rgba(14,43,33,0.62)_45%,rgba(8,24,18,0.92)_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(201,151,48,0.22),transparent_58%),radial-gradient(circle_at_82%_88%,rgba(30,122,95,0.38),transparent_55%)]"
      />
      <Image
        src="/logo.png"
        alt=""
        width={52}
        height={52}
        className="relative rounded-full shadow-[0_10px_28px_rgba(0,0,0,0.45)] ring-1 ring-[#f3e2bd]/30"
      />
      <div aria-hidden="true" className="tea-loader relative">
        <span className="tea-loader-shape tea-loader-gold" />
        <span className="tea-loader-shape tea-loader-cream" />
      </div>
      <p className="relative font-mono text-[11px] uppercase tracking-[0.22em] text-[#f3e2bd]/85">
        {label}
      </p>
    </div>
  );
}
