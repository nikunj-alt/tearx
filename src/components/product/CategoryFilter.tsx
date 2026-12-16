"use client";

import { useMemo, useState } from "react";
import type { Product, Category } from "@/lib/types";
import { categories, categoryLabels } from "@/lib/data/products";
import ProductGrid from "./ProductGrid";
import { useSiteContent } from "@/hooks/useSiteContent";
import { categoryLabel } from "@/lib/site-content";

export default function CategoryFilter({ products }: { products: Product[] }) {
  const [active, setActive] = useState<Category | "all">("all");
  const c = useSiteContent();

  const filtered = useMemo(
    () => (active === "all" ? products : products.filter((p) => p.category === active)),
    [products, active],
  );

  const tabs: (Category | "all")[] = ["all", ...categories];

  return (
    <div>
      <div className="segmented mb-8" role="group" aria-label="Filter by category">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActive(tab)}
            aria-pressed={active === tab}
            className={active === tab ? "" : "text-moss hover:text-leaf-deep dark:text-white/80 dark:hover:text-white"}
          >
            {tab === "all" ? c.shop_all_label : categoryLabel(c, tab, categoryLabels[tab])}
          </button>
        ))}
      </div>
      <p className="mb-6 text-sm text-moss">{filtered.length} product{filtered.length === 1 ? "" : "s"}</p>
      <ProductGrid products={filtered} />
    </div>
  );
}
