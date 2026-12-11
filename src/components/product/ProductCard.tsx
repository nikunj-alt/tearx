"use client";

import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { categoryLabels } from "@/lib/data/products";
import { formatINR } from "@/lib/utils";
import { useSiteContent } from "@/hooks/useSiteContent";
import { categoryLabel } from "@/lib/site-content";
import { useCart } from "@/components/cart/CartProvider";

export default function ProductCard({ product }: { product: Product }) {
  const c = useSiteContent();
  const { addItem, openCart } = useCart();
  return (
    <article className="group flex flex-col overflow-hidden rounded-biophilic bg-white/70 shadow-soft ring-1 ring-leaf-deep/8 transition-all duration-300 hover:-translate-y-1 hover:shadow-natural">
      <Link href={`/products/${product.slug}`} className="relative block aspect-square overflow-hidden bg-kraft">
        <Image
          src={product.image}
          alt={product.name}
          fill
          className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        />
        {!product.inStock && (
          <span className="absolute left-4 top-4 rounded-full bg-soil/85 px-3 py-1 text-xs font-medium text-oat">
            {c.product_back_soon}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-tea">
          {categoryLabel(c, product.category, categoryLabels[product.category])}
        </p>
        <h3 className="mt-2 font-display text-[1.35rem] font-medium text-leaf-deep">
          <Link href={`/products/${product.slug}`} className="hover:underline">{product.name}</Link>
        </h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-moss">
          {product.shortDescription}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-leaf-deep/10 pt-4">
          <span className="font-display text-xl font-bold text-leaf-deep">
            {formatINR(product.price)}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!product.inStock}
              onClick={() => { addItem(product.slug); openCart(); }}
              className="min-h-11 rounded-full bg-leaf-deep px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sprout-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {product.inStock ? c.product_add_to_cart : c.product_back_soon}
            </button>
            <Link
              href={`/products/${product.slug}`}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-tea hover:underline"
            >
              {c.product_view_label}
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
