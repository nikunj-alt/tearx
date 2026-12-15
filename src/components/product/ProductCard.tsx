"use client";

import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { categoryLabels } from "@/lib/data/products";
import { formatINR } from "@/lib/utils";
import { useSiteContent } from "@/hooks/useSiteContent";
import { categoryLabel } from "@/lib/site-content";
import { useCart } from "@/components/cart/CartProvider";
import DepthCard from "@/components/ui/DepthCard";
import GlareHover from "@/components/ui/GlareHover";

export default function ProductCard({ product }: { product: Product }) {
  const c = useSiteContent();
  const { addItem, openCart } = useCart();
  return (
    <DepthCard
      className="h-full rounded-biophilic"
      innerClassName="h-full rounded-biophilic"
      maxTilt={9}
      lift={10}
    >
      <article className="group flex h-full flex-col overflow-hidden rounded-biophilic border border-black/5 bg-white/75 backdrop-blur-xl shadow-soft transition-[box-shadow,border-color] duration-200 [transition-timing-function:var(--ease-out)] hover:border-leaf-deep/25 hover:shadow-natural dark:border-white/12 dark:bg-[#0d2219]/75 dark:hover:border-[#f3e2bd]/35">
        <Link href={`/products/${product.slug}`} className="relative block aspect-square overflow-hidden bg-kraft">
          <GlareHover className="h-full w-full">
            <Image
              src={product.image}
              alt={product.name}
              fill
              className="object-cover transition-transform duration-500 [transition-timing-function:var(--ease-out)] group-hover:scale-[1.04] motion-reduce:transform-none"
            />
          </GlareHover>
          {!product.inStock && (
            <span className="absolute left-4 top-4 rounded-full bg-[#101D17]/85 px-3 py-1 text-xs font-medium text-[#f3e2bd]">
              {c.product_back_soon}
            </span>
          )}
        </Link>
        <div className="flex flex-1 flex-col p-6">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--tea-ink)]">
            {categoryLabel(c, product.category, categoryLabels[product.category])}
          </p>
          <h3 className="mt-2 font-display text-[1.35rem] font-medium text-leaf-deep">
            <Link href={`/products/${product.slug}`} className="hover:underline">{product.name}</Link>
          </h3>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-moss">
            {product.shortDescription}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-leaf-deep/10 pt-4">
            <span className="font-mono text-lg font-medium tracking-tight text-leaf-deep">
              {formatINR(product.price)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!product.inStock}
                onClick={() => { addItem(product.slug); openCart(); }}
                className="min-h-11 rounded-full bg-leaf-deep px-4 py-2 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.16)] transition-[background-color,transform] duration-200 [transition-timing-function:var(--ease-out)] hover:bg-sprout-dark active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {product.inStock ? c.product_add_to_cart : c.product_back_soon}
              </button>
              <Link
                href={`/products/${product.slug}`}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--tea-ink)] hover:underline"
              >
                {c.product_view_label}
              </Link>
            </div>
          </div>
        </div>
      </article>
    </DepthCard>
  );
}
