"use client";

import Link from "next/link";
import Container from "@/components/layout/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import Reveal from "@/components/ui/Reveal";
import Button from "@/components/ui/Button";
import { LeafIcon, ArrowRightIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";
import { useSiteContent } from "@/hooks/useSiteContent";

// Fixed three cards (admin edits their words; links stay in code).
const GUIDE_HREFS = ["/process", "/about", "/contact"];

export default function GuidesPage() {
  const c = useSiteContent();
  const GUIDES = ([1, 2, 3] as const).map((n, i) => ({
    n: `0${n}`, href: GUIDE_HREFS[i],
    eyebrow: c[`guide_${n}_eyebrow`], title: c[`guide_${n}_title`],
    body: c[`guide_${n}_body`], cta: c[`guide_${n}_cta`],
  }));
  return (
    <Container className="py-16 sm:py-24">
      <Reveal>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <SectionHeading
            tag={c.guides_tag}
            title={c.guides_title}
            subtitle={c.guides_subtitle}
          />
          <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
        </div>
      </Reveal>

      <div className="mt-14 grid gap-6 md:grid-cols-3">
        {GUIDES.map((g, i) => (
          <Reveal key={g.n} delay={i * 0.08}>
            <div className="glass flex h-full flex-col rounded-biophilic p-7">
              <div className="flex items-center justify-between">
                <span className="font-display text-3xl font-light text-tea/70">{g.n}</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf-deep text-white">
                  <LeafIcon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-5 text-xs font-semibold uppercase tracking-[0.22em] text-tea">{g.eyebrow}</p>
              <h2 className="mt-2 font-display text-2xl font-medium text-leaf-deep">{g.title}</h2>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-moss">{g.body}</p>
              <Link href={g.href} className="group mt-6 inline-flex items-center gap-2 text-sm font-semibold text-leaf-deep transition-colors hover:text-tea">
                {g.cta}
                <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal className="mt-14 text-center">
        <p className="text-sm text-stone">{c.guides_footer_note}</p>
        <Link href="/about" className="mt-5 inline-block">
          <Button variant="outline" fullWidth={false}>{c.guides_footer_cta}</Button>
        </Link>
      </Reveal>
    </Container>
  );
}
