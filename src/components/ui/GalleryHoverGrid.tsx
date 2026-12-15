"use client";

import Reveal from "@/components/ui/Reveal";
import MagicBento, { type BentoItem } from "@/components/ui/MagicBento";

interface GalleryHoverGridProps {
  heading?: string;
  subheading?: string;
  items: BentoItem[];
}

export default function GalleryHoverGrid({
  heading = "The TeaRX Craft Gallery",
  subheading = "Handmade from used chai leaves, neem, rice flour & gond.",
  items,
}: GalleryHoverGridProps) {
  return (
    <section className="w-full">
      <Reveal className="mb-8 max-w-2xl">
        <h2 className="font-serif-display shiny-text text-3xl sm:text-4xl lg:text-5xl">{heading}</h2>
        <p className="mt-2 text-sm text-moss sm:text-base">{subheading}</p>
      </Reveal>
      <Reveal delay={0.08}>
        <MagicBento items={items} />
      </Reveal>
    </section>
  );
}
