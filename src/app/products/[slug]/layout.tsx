import type { Metadata } from "next";
import { getInitialProducts } from "@/lib/server/products";
import { seoContent } from "@/lib/server/seo";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  // Live catalogue, so deleted products get no SEO title either.
  const product = (await getInitialProducts()).find((p) => p.slug === slug);
  // Product-driven, with an editable suffix. Unknown slug keeps title-only
  // metadata, so the shop description is still inherited as before.
  const { seo_product_suffix } = await seoContent();
  return product
    ? { title: `${product.name} ${seo_product_suffix}`, description: product.shortDescription }
    : { title: `Product ${seo_product_suffix}` };
}

import type { ReactNode } from "react";
import { Suspense } from "react";

// Product detail is DB-driven (slugs unknown at build time) and is a fully
// client page: it resolves its slug via useParams() and reads the catalog from
// context. Wrap children in a Suspense boundary so the route gets a fallback
// shell during prerendering and the params resolve on demand.
function DetailFallback() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-12 sm:py-20">
      <div className="h-5 w-24 animate-pulse rounded-full bg-moss/15" />
      <div className="mt-8 grid gap-12 lg:grid-cols-2">
        <div className="aspect-square animate-pulse rounded-3xl bg-moss/15" />
        <div className="flex flex-col gap-4">
          <div className="h-6 w-28 animate-pulse rounded-full bg-moss/15" />
          <div className="h-9 w-2/3 animate-pulse rounded-full bg-moss/15" />
          <div className="h-8 w-32 animate-pulse rounded-full bg-moss/15" />
          <div className="mt-4 h-24 animate-pulse rounded-xl bg-moss/15" />
        </div>
      </div>
    </div>
  );
}

export default function ProductDetailLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<DetailFallback />}>{children}</Suspense>;
}
