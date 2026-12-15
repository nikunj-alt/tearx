"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, notFound } from "next/navigation";
import Container from "@/components/layout/Container";
import Badge from "@/components/ui/Badge";
import AddToCartButton from "@/components/product/AddToCartButton";
import ProductCard from "@/components/product/ProductCard";
import { categoryLabels } from "@/lib/data/products";
import { formatINR } from "@/lib/utils";
import { useProductCatalog } from "@/components/product/ProductCatalogProvider";
import { LeafIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";
import DepthCard from "@/components/ui/DepthCard";
import ReviewsSection from "@/components/reviews/ReviewsSection";
import { useSiteContent } from "@/hooks/useSiteContent";
import { categoryLabel } from "@/lib/site-content";

export default function ProductDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? "";
  const { getProduct, getRelatedProducts, loading } = useProductCatalog();
  const c = useSiteContent();
  const product = getProduct(slug);

  // The catalogue is read on the server; this only covers that read
  // failing, when the client fetch has not settled yet.
  // Show loading until it settles instead of 404-ing a direct visit.
  if (!product && loading) {
    return (
      <Container className="py-12 sm:py-20">
        <div aria-busy="true" aria-label="Loading product" className="grid gap-12 lg:grid-cols-2">
          <div className="aspect-[4/5] animate-pulse rounded-biophilic bg-kraft" />
          <div className="space-y-4">
            <div className="h-6 w-32 animate-pulse rounded-full bg-kraft" />
            <div className="h-10 w-3/4 animate-pulse rounded bg-kraft" />
            <div className="h-8 w-24 animate-pulse rounded bg-kraft" />
            <div className="h-24 animate-pulse rounded-xl bg-kraft/70" />
          </div>
        </div>
      </Container>
    );
  }
  if (!product) notFound();

  const related = getRelatedProducts(product.slug, product.category);

  return (
    <>
    <Container className="py-12 sm:py-20">
      {/* Breadcrumb */}
      <nav className="mb-8 flex items-center gap-2 text-sm text-moss" aria-label="Breadcrumb">
        <Link href="/products" className="hover:text-leaf-deep">{c.product_breadcrumb}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-leaf-deep">{product.name}</span>
      </nav>

      <div className="grid gap-12 lg:grid-cols-2">
        <DepthCard className="rounded-biophilic" innerClassName="rounded-biophilic" maxTilt={7} lift={10}>
          <div className="relative aspect-[4/5] overflow-hidden rounded-biophilic bg-kraft shadow-natural">
            <Image src={product.image} alt={product.name} fill priority className="object-cover" />
          </div>
        </DepthCard>

        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="tea">{categoryLabel(c, product.category, categoryLabels[product.category])}</Badge>
            {product.impact && <Badge>{product.impact}</Badge>}
          </div>

          <h1 className="mt-4 text-4xl font-medium text-leaf-deep">{product.name}</h1>
          <p className="mt-3 font-display text-3xl font-medium text-sprout-dark">
            {formatINR(product.price)}
          </p>

          <div className="mt-6 flex items-start gap-3 rounded-xl bg-white/50 p-4">
            <BrandLogo className="mt-0.5 h-8 w-8 ring-1 ring-leaf-deep/20" sizes="32px" />
            <p className="text-sm leading-relaxed text-moss">{product.description}</p>
          </div>

          <div className="mt-8">
            <AddToCartButton slug={product.slug} inStock={product.inStock} />
          </div>

          <div className="mt-8 border-t border-moss/15 pt-6 text-sm text-moss">
            <p className="flex items-center gap-2">
              <LeafIcon className="h-4 w-4 text-sprout" />
              {c.product_note_1}
            </p>
            <p className="mt-2 flex items-center gap-2">
              <LeafIcon className="h-4 w-4 text-sprout" />
              {c.product_note_2}
            </p>
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20">
          <h2 className="mb-6 text-2xl font-medium text-leaf-deep">{c.product_related_title}</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        </section>
      )}
    </Container>
    <ReviewsSection productSlug={slug} />
    </>
  );
}
