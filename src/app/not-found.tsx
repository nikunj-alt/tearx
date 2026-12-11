import Link from "next/link";
import { CText } from "@/components/content/SiteContent";
import ChaiScene from "@/components/not-found/ChaiScene";

/**
 * Nikunj's 404: chai flowing through the whole window from a tipped
 * kulhad, a tree shedding its leaves into the pool, all rendered in
 * real WebGL 3D with particle physics (see ChaiScene). The words stay
 * admin-editable; the status stays a real 404.
 */
export default function NotFound() {
  return (
    <section
      id="tearx-404"
      className="relative isolate h-[calc(100svh-5.5rem)] min-h-[540px] w-full overflow-hidden"
      style={{
        background:
          "radial-gradient(90% 70% at 72% 8%, #33513d 0%, transparent 55%)," +
          "radial-gradient(70% 55% at 18% 100%, #2a1c0e 0%, transparent 60%)," +
          "linear-gradient(180deg, #16291e 0%, #10241b 52%, #0b1a13 100%)",
      }}
    >
      <ChaiScene />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(8,20,14,0.72)_0%,rgba(8,20,14,0.38)_42%,transparent_68%)] max-sm:bg-[linear-gradient(180deg,rgba(8,20,14,0.78)_0%,rgba(8,20,14,0.35)_55%,transparent_78%)]"
      />
      <div className="pointer-events-none relative z-10 mx-auto flex h-full w-full max-w-7xl flex-col justify-center px-6 pb-24 max-sm:justify-start max-sm:pt-8 sm:px-10 lg:px-14">
        <p className="font-display text-sm font-bold tracking-[0.42em] text-tea-light">404</p>
        <h1 className="mt-5 max-w-[11ch] font-display text-[2.6rem] leading-[1.02] font-semibold tracking-tight text-[#f3ead8] uppercase sm:text-6xl lg:text-7xl">
          <CText k="not_found_title" />
        </h1>
        <p className="mt-6 max-w-md text-base leading-relaxed text-[#c9d8c8] sm:text-lg">
          <CText k="not_found_body" />
        </p>
        <div className="pointer-events-auto mt-9 flex max-sm:mt-6 flex-wrap gap-3">
          <Link href="/" className="inline-flex min-h-12 items-center rounded-full bg-[#f3ead8] px-7 text-sm font-semibold text-[#14261c] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-tea-light">
            <CText k="not_found_cta" />
          </Link>
          <Link href="/products" className="inline-flex min-h-12 items-center rounded-full border border-[#f3ead8]/45 px-7 text-sm font-semibold text-[#f3ead8] backdrop-blur-sm transition hover:border-[#f3ead8] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-tea-light">
            <CText k="hero_cta_primary" />
          </Link>
        </div>
      </div>
    </section>
  );
}
