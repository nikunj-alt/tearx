"use client";

import Image from "next/image";
import Link from "next/link";
import Container from "@/components/layout/Container";
import Button from "@/components/ui/Button";
import SectionHeading from "@/components/ui/SectionHeading";
import Reveal, { RevealWords } from "@/components/ui/Reveal";
import { CardStack, CardStackItem } from "@/components/ui/card-stack";
import ProductCard from "@/components/product/ProductCard";
import { processStepsFrom } from "@/lib/site-content";
import { useProductCatalog } from "@/components/product/ProductCatalogProvider";
import InTransitBand from "@/components/home/InTransitBand";
import dynamic from "next/dynamic";
const ChaiJourney = dynamic(() => import("@/components/home/ChaiJourney"), { loading: () => <div className="min-h-[60vh]" aria-hidden /> });
import ReviewsSection from "@/components/reviews/ReviewsSection";
import IngredientsFeature from "@/components/home/IngredientsFeature";
import WireframeGlobe from "@/components/home/WireframeGlobe";
import { ArrowRightIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";
import LiquidMetalButton from "@/components/ui/LiquidMetalButton";
import InteractiveHoverButton from "@/components/ui/InteractiveHoverButton";
import TubelightNavBar from "@/components/ui/TubelightNavBar";
import GalleryHoverGrid from "@/components/ui/GalleryHoverGrid";
import DepthCard from "@/components/ui/DepthCard";
import GlareHover from "@/components/ui/GlareHover";
import { Home as HomeIcon, ShoppingBag, Compass, BookOpen, MapPin } from "lucide-react";
import { useCart } from "@/components/cart/CartProvider";
import { useSiteContent } from "@/hooks/useSiteContent";

export default function Home() {
  const { products } = useProductCatalog();
  const { addItem } = useCart();
  const c = useSiteContent();

  const featuredExplicit = products.filter((p) => p.featured);
  const featured = [
    ...featuredExplicit,
    ...products.filter((p) => !p.featured),
  ].slice(0, 3);
  const heroProduct = products.find((p) => p.slug === "leaf-pen-stand") || products[0];
  const priceOf = (slug: string) => products.find((p) => p.slug === slug)?.price;
  const prices = products.map((p) => p.price);
  // Derived from the live catalogue, never the editable stat text: a stale
  // admin value must not contradict the products on the page.
  const priceRange = prices.length ? `₹${Math.min(...prices)}–₹${Math.max(...prices)}` : null;
  const codEnabled = c.cod_enabled === "true";

  const carouselItems: CardStackItem[] = products.map((p) => ({
    id: p.slug,
    title: p.name,
    description: `₹${p.price} · ${p.shortDescription}`,
    imageSrc: p.image,
    href: `/products/${p.slug}`,
  }));

  return (
    <>
      <InTransitBand />

      {/* Hero — Transparent Editorial layer over fixed hovering wallpaper */}
      <section className="relative isolate overflow-hidden flex min-h-[78vh] flex-col justify-center pt-8 pb-10 sm:pt-12 sm:pb-12">
        {/* Atmospheric gradient scrim so body::before parallax wallpaper shines through */}
        <div className="pointer-events-none absolute inset-0 z-0">
          <div className="absolute inset-0 bg-gradient-to-t from-[#081510]/85 via-[#0c2018]/48 to-[#081510]/45 dark:from-[#081510]/70 dark:via-[#0c2018]/30 dark:to-[#081510]/30" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#07140f]/70 via-transparent to-[#07140f]/55 dark:from-[#07140f]/55 dark:to-[#07140f]/40" />
        </div>

        <Container className="relative z-10 grid items-center gap-8 sm:gap-12 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Left Column: Editorial Serif Hero */}
          <div className="max-w-2xl text-left">
            {/* Micro Eyebrow */}
            <div style={{ "--rise-i": 0 } as React.CSSProperties} className="rise mb-6 inline-flex items-center gap-2.5 rounded-full bg-white/10 pl-1.5 pr-4 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#f3e2bd] backdrop-blur-md border border-white/15">
              <BrandLogo className="h-6 w-6 ring-1 ring-white/40" sizes="24px" priority />
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
              <span>{c.hero_eyebrow}</span>
            </div>

            <h1 className="font-serif-display text-[2.65rem] leading-[1.02] text-white sm:text-7xl lg:text-[5.25rem] drop-shadow-[0_2px_30px_rgba(0,0,0,0.5)]">
              <RevealWords immediate text={c.hero_title} delay={0.1} stagger={0.1} />
              <span className="text-gold italic font-normal block mt-1">
                <RevealWords immediate text={c.hero_title_accent} delay={0.45} stagger={0.1} />
              </span>
            </h1>

            {/* Subtitle */}
            <p style={{ "--rise-i": 2 } as React.CSSProperties} className="rise mt-6 max-w-[60ch] text-base sm:text-lg leading-relaxed text-white/80">
              {c.hero_subtitle}
            </p>

            {/* BhoomiX-style LiquidMetal + InteractiveHover CTAs */}
            <div style={{ "--rise-i": 3 } as React.CSSProperties} className="rise mt-8 flex flex-wrap items-center gap-4">
              <LiquidMetalButton href="/products" label={c.hero_cta_primary} width={196} />
              <InteractiveHoverButton href="/process" text={c.hero_cta_secondary} variant="glass" />
            </div>

            {/* Buy path above the fold: real price range + payment, from live settings */}
            <p style={{ "--rise-i": 4 } as React.CSSProperties} className="rise mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-white">
              {priceRange && <span className="font-mono font-medium">{priceRange}</span>}
              {codEnabled && <span className="inline-flex items-center gap-2 text-[13px] text-emerald-100"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Cash on Delivery available</span>}
              <span className="font-medium text-white/75">{c.home_stat_2_value} pieces a week, small batches</span>
            </p>

          </div>

          {/* Right Column: Hero Visual Feature Card */}
          <div style={{ "--rise-i": 5 } as React.CSSProperties} className="rise relative mx-auto w-full max-w-sm sm:max-w-md">
            <DepthCard className="rounded-3xl" innerClassName="rounded-3xl" maxTilt={8} lift={10}>
              <div className="relative aspect-[4/5] overflow-hidden rounded-3xl p-3 border border-white/20 shadow-2xl backdrop-blur-md bg-white/10">
                <div className="relative h-full w-full overflow-hidden rounded-2xl bg-[#0b1b14]">
                  <Image
                    src={heroProduct?.image ?? "/products/leaf-pen-stand.jpg"}
                    alt={heroProduct?.name ?? "TeaRX product"}
                    fill
                    priority
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />

                  {/* Bottom Card Pill info */}
                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <div className="glass-strong rounded-2xl p-4 shadow-lg flex items-center justify-between border border-white/30">
                      <div className="flex items-center gap-3">
                        <BrandLogo
                          className="h-11 w-11 ring-2 ring-leaf-deep/20 shadow-sm"
                          sizes="44px"
                          priority
                        />
                        <div>
                          <p className="font-display text-base font-bold text-soil">{heroProduct?.name}</p>
                          <p className="text-xs text-moss font-medium">{c.hero_product_note}</p>
                        </div>
                      </div>
                      <span className="font-display text-lg font-bold text-leaf-deep">
                        ₹{heroProduct?.price}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </DepthCard>

            {/* Wireframe Globe Circular Badge */}
            <div className="glass-strong absolute -top-4 -right-4 flex items-center gap-3 rounded-2xl p-3 shadow-natural border border-tea/40 z-10 backdrop-blur-xl">
              <div className="h-12 w-12 overflow-hidden rounded-xl bg-leaf-deep/15 flex items-center justify-center">
                <WireframeGlobe className="h-full w-full" />
              </div>
              <div className="pr-2 text-left">
                <p className="text-[10px] font-bold uppercase tracking-wider text-tea">{c.hero_badge_tag}</p>
                <p className="font-display text-xs font-semibold text-leaf-deep">{c.hero_badge_title}</p>
              </div>
            </div>
          </div>
        </Container>
        <p className="relative z-10 pt-7 text-center font-mono text-[11px] uppercase tracking-[0.14em] text-white/60">{c.hero_scroll_label}</p>
      </section>

      {/* Route-aware Tubelight quick-nav strip */}
      <div className="scrollbar-hide mt-8 mb-4 flex justify-center overflow-x-auto px-4">
        <TubelightNavBar
          items={[
            { name: "Home", url: "/", icon: HomeIcon },
            { name: "Market", url: "/products", icon: ShoppingBag },
            { name: "Process", url: "/process", icon: Compass },
            { name: "Guides", url: "/guides", icon: BookOpen },
            { name: "Find Us", url: "/find-us", icon: MapPin },
          ]}
        />
      </div>

      {/* The actual range, drifting by — real names and live prices only,
          nothing rendered when the catalogue has not loaded. Pauses on
          hover; still under prefers-reduced-motion. */}
      {products.length > 0 && (
        <div className="marquee overflow-hidden border-b border-leaf-deep/10 bg-oat py-3.5" aria-label="The TeaRX range">
          <div className="marquee-track flex w-max items-center gap-10 pr-10">
            {[false, true].map((dup) => (
              <span key={String(dup)} aria-hidden={dup || undefined} className="flex items-center gap-10">
                {products.map((p) => (
                  <span key={p.slug} className="flex items-baseline gap-2.5 whitespace-nowrap text-sm text-moss">
                    {p.name}
                    <span className="font-mono text-[13px] font-medium text-leaf-deep">₹{p.price}</span>
                    <span aria-hidden className="ml-7 h-1 w-1 rounded-full bg-tea/70" />
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      )}

      <ChaiJourney />

      {/* Featured Products Grid */}
      <section className="py-20 sm:py-28 bg-kraft/50">
        <Container>
          <Reveal>
            <div className="flex items-end justify-between gap-4">
              <SectionHeading tag={c.home_featured_tag} title={c.home_featured_title} />
              <Link
                href="/products"
                className="hidden shrink-0 items-center gap-2 border-b-2 border-tea/60 pb-0.5 text-sm font-semibold text-tea transition-colors hover:border-leaf-deep hover:text-leaf-deep sm:inline-flex"
              >
                {c.home_featured_cta} <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((product, i) => (
              <Reveal key={product.slug} delay={i * 0.08}>
                <ProductCard product={product} />
              </Reveal>
            ))}
          </div>
          <div className="mt-10 text-center sm:hidden">
            <Link href="/products">
              <Button fullWidth variant="outline">{c.home_featured_cta_mobile}</Button>
            </Link>
          </div>
        </Container>
      </section>

      {/* Stats Bar */}
      <section className="border-y border-leaf-deep/15 bg-white/70 backdrop-blur-md">
        <Container className="grid grid-cols-2 gap-6 py-8 sm:gap-8 sm:py-10 lg:grid-cols-4">
          {([1, 2, 3, 4] as const).map((n) => ({ value: c[`home_stat_${n}_value`], label: c[`home_stat_${n}_label`] })).map((stat) => (
            <div key={stat.label} className="text-center lg:text-left">
              <p className="font-display text-3xl sm:text-4xl font-bold text-leaf-deep">{stat.value}</p>
              <p className="mt-1 text-xs sm:text-sm text-moss font-medium">{stat.label}</p>
            </div>
          ))}
        </Container>
      </section>

      {/* Bento Grid Section — Video 01:25 - 01:34 ("Everything you need") */}
      <section className="py-20 sm:py-28 bg-oat">
        <Container>
          <Reveal>
            <div className="text-center max-w-2xl mx-auto mb-14">
              <span className="inline-block font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--tea-ink)] mb-2">
                {c.home_bento_tag}
              </span>
              <h2 className="font-display text-3xl sm:text-5xl font-bold text-soil">
                {c.home_bento_title}
              </h2>
              <p className="mt-3 text-sm sm:text-base text-moss">
                {c.home_bento_subtitle}
              </p>
            </div>
          </Reveal>

          {/* Bento Grid Layout */}
          <div className="grid gap-6 md:grid-cols-3 lg:grid-cols-4">
            
            {/* Bento Card 1: Featured Spotlight Product (2 cols) */}
            <DepthCard className="md:col-span-2 lg:col-span-2 h-full rounded-3xl" innerClassName="h-full rounded-3xl">
              <GlareHover className="h-full rounded-3xl glass-strong border border-white/50 dark:border-white/15 p-6 sm:p-8 flex flex-col justify-between shadow-soft hover:shadow-natural transition-all group">
                <div className="flex items-center justify-between pb-4">
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200">
                    {c.home_spotlight_badge}
                  </span>
                  <span className="text-xs font-medium text-stone">{c.home_spotlight_meta}</span>
                </div>

                <div className="relative aspect-[16/10] w-full my-4 overflow-hidden rounded-2xl bg-kraft">
                  <Image
                    src="/products/leaf-pen-stand.jpg"
                    alt="Leaf Pen Stand"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>

                <div className="pt-2">
                  <h3 className="font-display text-2xl font-bold text-leaf-deep">{c.home_spotlight_title}</h3>
                  <p className="mt-1 text-xs sm:text-sm text-moss leading-relaxed">
                    {c.home_spotlight_body}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-leaf-deep/10 pt-4">
                    <span className="font-display text-xl font-bold text-soil">₹{priceOf("leaf-pen-stand")}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          const item = products.find((p) => p.slug === "leaf-pen-stand");
                          if (item) addItem(item.slug);
                        }}
                        className="rounded-xl bg-leaf-deep px-4 py-2 text-xs font-semibold text-white hover:bg-sprout-dark transition-colors"
                      >
                        {c.home_quick_add}
                      </button>
                      <Link
                        href="/products/leaf-pen-stand"
                        className="rounded-xl border border-leaf-deep/20 px-3 py-2 text-xs font-semibold text-leaf-deep hover:bg-white transition-colors dark:border-white/20 dark:hover:bg-white/10"
                      >
                        {c.home_details_label}
                      </Link>
                    </div>
                  </div>
                </div>
              </GlareHover>
            </DepthCard>

            {/* Bento Card 2: Leaf Coaster Set */}
            <DepthCard className="h-full rounded-3xl" innerClassName="h-full rounded-3xl">
              <div className="h-full rounded-3xl glass-strong border border-white/50 p-6 flex flex-col justify-between shadow-soft hover:shadow-natural transition-all group">
                <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-kraft">
                  <Image
                    src="/products/leaf-coaster-set.jpg"
                    alt="Leaf Coaster Set"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="pt-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-tea">{c.home_card_2_tag}</span>
                  <h4 className="font-display text-lg font-bold text-leaf-deep mt-0.5">{c.home_card_2_title}</h4>
                  <p className="text-xs text-moss mt-1 line-clamp-2">
                    {c.home_card_2_body}
                  </p>
                  <div className="mt-4 flex items-center justify-between pt-2 border-t border-leaf-deep/10">
                    <span className="font-bold text-soil">₹{priceOf("leaf-coaster-set")}</span>
                    <Link
                      href="/products/leaf-coaster-set"
                      className="text-xs font-semibold text-tea hover:underline"
                    >
                      {c.home_view_piece}
                    </Link>
                  </div>
                </div>
              </div>
            </DepthCard>

            {/* Bento Card 3: Tea-Soil Seedling Pots */}
            <DepthCard className="h-full rounded-3xl" innerClassName="h-full rounded-3xl">
              <div className="h-full rounded-3xl glass-strong border border-white/50 p-6 flex flex-col justify-between shadow-soft hover:shadow-natural transition-all group">
                <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-kraft">
                  <Image
                    src="/products/tea-soil-pots.jpg"
                    alt="Tea Soil Pots"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="pt-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-tea">{c.home_card_3_tag}</span>
                  <h4 className="font-display text-lg font-bold text-leaf-deep mt-0.5">{c.home_card_3_title}</h4>
                  <p className="text-xs text-moss mt-1 line-clamp-2">
                    {c.home_card_3_body}
                  </p>
                  <div className="mt-4 flex items-center justify-between pt-2 border-t border-leaf-deep/10">
                    <span className="font-bold text-soil">₹{priceOf("tea-soil-pots")}</span>
                    <Link
                      href="/products/tea-soil-pots"
                      className="text-xs font-semibold text-tea hover:underline"
                    >
                      {c.home_view_piece}
                    </Link>
                  </div>
                </div>
              </div>
            </DepthCard>

            <IngredientsFeature c={c} priceRange={priceRange} />

            {/* Bento Card 4: Decor & Stationery Showcase */}
            <div className="md:col-span-3 lg:col-span-2 rounded-3xl glass-strong border border-white/50 p-6 sm:p-7 flex flex-col justify-between shadow-soft">
              <div className="flex items-center justify-between pb-3 border-b border-leaf-deep/10">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-tea">{c.home_collection_tag}</span>
                  <h4 className="font-display text-xl font-bold text-leaf-deep">{c.home_collection_title}</h4>
                </div>
                <Link href="/products" className="text-xs font-semibold text-leaf-deep hover:underline">
                  {c.home_collection_cta}
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-4 my-3">
                <DepthCard className="rounded-2xl" innerClassName="rounded-2xl" maxTilt={10} lift={8}>
                  <Link href="/products/wall-leaf-tile" className="relative block aspect-[4/3] lg:aspect-[3/4] rounded-2xl overflow-hidden bg-kraft group">
                    <Image
                      src="/products/wall-leaf-tile.jpg"
                      alt="Wall Leaf Tile"
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent p-3 flex flex-col justify-end text-white">
                      <p className="text-xs font-bold">{c.home_tile_1_title}</p>
                      <p className="text-[11px] text-amber-200">₹{priceOf("wall-leaf-tile")} &bull; {c.home_tile_1_meta}</p>
                    </div>
                  </Link>
                </DepthCard>

                <DepthCard className="rounded-2xl" innerClassName="rounded-2xl" maxTilt={10} lift={8}>
                  <Link href="/products/leaf-notebook" className="relative block aspect-[4/3] lg:aspect-[3/4] rounded-2xl overflow-hidden bg-kraft group">
                    <Image
                      src="/products/leaf-notebook.jpg"
                      alt="Leaf Notebook"
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent p-3 flex flex-col justify-end text-white">
                      <p className="text-xs font-bold">{c.home_tile_2_title}</p>
                      <p className="text-[11px] text-amber-200">₹{priceOf("leaf-notebook")} &bull; {c.home_tile_2_meta}</p>
                    </div>
                  </Link>
                </DepthCard>
              </div>

              <div className="flex items-center justify-between text-xs text-moss pt-2">
                <span>{c.home_collection_note}</span>
                <span className="font-semibold text-leaf-deep">{c.home_collection_badge}</span>
              </div>
            </div>

          </div>
        </Container>
      </section>

      {/* BhoomiX MagicBento Craft Gallery */}
      {products.length > 0 && (
        <section className="py-14 sm:py-20">
          <Container>
            <GalleryHoverGrid
              heading={c.home_bento_title}
              subheading={c.home_bento_subtitle}
              items={products.slice(0, 6).map((p) => ({
                id: p.slug,
                title: p.name,
                summary: p.shortDescription,
                url: `/products/${p.slug}`,
                image: p.image,
                badge: `₹${p.price}`,
              }))}
            />
          </Container>
        </section>
      )}

      {/* The Range: 3D Swiping Card Stack Carousel */}
      <section className="bg-kraft/80 py-16 sm:py-32 border-y border-leaf-deep/10">
        <Container>
          <Reveal>
            <div className="text-center max-w-xl mx-auto mb-12">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--tea-ink)]">{c.home_range_tag}</span>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-soil mt-1">
                {c.home_range_title}
              </h2>
              <p className="text-sm text-moss mt-2">
                {c.home_range_subtitle}
              </p>
            </div>
          </Reveal>
          <Reveal>
            <CardStack
              items={carouselItems}
              maxVisible={5}
              cardWidth={480}
              cardHeight={320}
              overlap={0.48}
              autoAdvance
              intervalMs={2800}
              pauseOnHover
              showDots
            />
          </Reveal>
        </Container>
      </section>

      {/* The 7-Step Method */}
      <section className="py-16 sm:py-32 bg-oat">
        <Container>
          <Reveal>
            <SectionHeading
              tag={c.home_method_tag}
              title={c.home_method_title}
              subtitle={c.home_method_subtitle}
            />
          </Reveal>
          <div className="mt-14 grid gap-x-10 gap-y-8 border-t border-leaf-deep/15 pt-10 sm:grid-cols-2 lg:grid-cols-3">
            {processStepsFrom(c).slice(0, 6).map((step, i) => (
              <Reveal key={step.n} delay={i * 0.05}>
                <div className="group rounded-2xl glass p-6 hover:shadow-soft transition-all">
                  <span className="font-display text-3xl font-light text-tea">
                    {String(step.n).padStart(2, "0")}
                  </span>
                  <h3 className="font-display text-xl font-bold text-leaf-deep mt-3">{step.title}</h3>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed text-moss">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-12 text-center">
            <Link
              href="/process"
              className="inline-flex items-center gap-2 rounded-full bg-leaf-deep px-6 py-3 text-xs font-semibold text-white shadow-soft hover:bg-sprout-dark transition-all"
            >
              <span>{c.home_method_cta}</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </Reveal>
        </Container>
      </section>

      {/* Our Story */}
      <section className="py-16 sm:py-32 bg-oat">
        <Container className="grid items-center gap-14 lg:grid-cols-2">
          <Reveal className="order-2 lg:order-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--tea-ink)]">{c.home_story_tag}</span>
            <h2 className="font-display text-3xl sm:text-5xl font-bold text-soil mt-2">
              {c.home_story_title}
            </h2>
            <p className="mt-5 text-sm sm:text-base leading-relaxed text-moss">
              {c.home_story_body}
            </p>
            <div className="mt-8">
              <Link href="/about">
                <button className="rounded-full border border-leaf-deep/30 px-6 py-2.5 text-xs font-semibold text-leaf-deep hover:bg-leaf-deep hover:text-white transition-all">
                  {c.home_story_cta}
                </button>
              </Link>
            </div>
          </Reveal>

          <Reveal delay={0.1} className="order-1 lg:order-2">
            <div className="relative aspect-[4/5] overflow-hidden rounded-3xl p-3 glass-strong shadow-natural">
              <div className="relative h-full w-full overflow-hidden rounded-2xl bg-kraft">
                <Image
                  src="/products/spoon-bookmark.jpg"
                  alt="Handcrafted spoon bookmark"
                  fill
                  className="object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-leaf-deep/90 via-leaf-deep/40 to-transparent p-6 text-white">
                  <div className="flex items-center gap-3">
                    <BrandLogo className="h-9 w-9 ring-2 ring-white/50 shadow-soft" sizes="36px" />
                    <p className="text-xs font-medium flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
                      {c.home_story_caption}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </Container>
      </section>

      <ReviewsSection />
    </>
  );
}
