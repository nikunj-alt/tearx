"use client";

import Container from "@/components/layout/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import CategoryFilter from "@/components/product/CategoryFilter";
import { useProductCatalog } from "@/components/product/ProductCatalogProvider";
import BrandLogo from "@/components/ui/BrandLogo";
import { useSiteContent } from "@/hooks/useSiteContent";

export default function ProductsPage() {
  const { products, loading } = useProductCatalog();
  const c = useSiteContent();

  return (
    <Container className="py-16 sm:py-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <SectionHeading
          tag={c.shop_tag}
          title={c.shop_title}
          subtitle={c.shop_subtitle}
        />
        <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
      </div>
      <div className="mt-10">
        {loading && products.length === 0 ? (
          <div aria-busy="true" aria-label="Loading products" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-4">
                <div className="aspect-[4/5] animate-pulse rounded-biophilic bg-kraft" />
                <div className="h-5 w-2/3 animate-pulse rounded bg-kraft" />
                <div className="h-4 w-1/3 animate-pulse rounded bg-kraft" />
              </div>
            ))}
          </div>
        ) : (
          <CategoryFilter products={products} />
        )}
      </div>
    </Container>
  );
}
