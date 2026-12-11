"use client";

import Link from "next/link";
import Container from "@/components/layout/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import Button from "@/components/ui/Button";
import { useSiteContent } from "@/hooks/useSiteContent";
import { LeafIcon, ArrowRightIcon } from "@/components/icons";
import LiveLocationButton from "@/components/location/LiveLocationButton";
import BrandLogo from "@/components/ui/BrandLogo";

// Fixed three cards; destinations stay in code (card 3 mails the editable
// contact email), the words are admin-editable.

export default function FindUsPage() {
  const c = useSiteContent();
  const PLACES = ([1, 2, 3] as const).map((n) => ({
    kind: c[`find_us_${n}_kind`], title: c[`find_us_${n}_title`],
    body: c[`find_us_${n}_body`], cta: c[`find_us_${n}_cta`],
    href: n === 1 ? "/products" : n === 2 ? "/about" : `mailto:${c.contact_email}`,
    external: n === 3,
  }));
  return (
    <Container className="py-16 sm:py-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <SectionHeading
          tag={c.find_us_tag}
          title={c.find_us_title}
          subtitle={c.find_us_subtitle}
        />
        <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
      </div>

      <div className="mt-14 grid gap-6 md:grid-cols-3">
        {PLACES.map((p) => (
          <div key={p.title} className="glass flex h-full flex-col rounded-biophilic p-7">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf-deep text-white">
              <LeafIcon className="h-5 w-5" />
            </span>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.22em] text-tea">{p.kind}</p>
            <h2 className="mt-2 font-display text-2xl font-medium text-leaf-deep">{p.title}</h2>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-moss">{p.body}</p>
            {p.external ? (
              <a
                href={p.href}
                className="group mt-6 inline-flex items-center gap-2 text-sm font-semibold text-leaf-deep transition-colors hover:text-tea"
              >
                {p.cta}
                <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </a>
            ) : (
              <Link href={p.href} className="group mt-6 inline-flex items-center gap-2 text-sm font-semibold text-leaf-deep transition-colors hover:text-tea">
                {p.cta}
                <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="mt-14">
        <div className="glass mx-auto max-w-lg rounded-biophilic p-7 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-tea">{c.find_us_location_tag}</p>
          <h2 className="mt-2 font-display text-2xl font-medium text-leaf-deep">{c.find_us_location_title}</h2>
          <p className="mt-3 text-sm leading-relaxed text-moss">
            {c.find_us_location_body}
          </p>
          <div className="mt-6 flex justify-center">
            <LiveLocationButton />
          </div>
        </div>
      </div>

      <div className="mt-14 text-center">
        <p className="text-sm text-stone">{c.find_us_footer_note}</p>
        <Link href="/products" className="mt-5 inline-block">
          <Button>{c.find_us_footer_cta}</Button>
        </Link>
      </div>
    </Container>
  );
}
