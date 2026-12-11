"use client";

import Image from "next/image";
import { useProductCatalog } from "@/components/product/ProductCatalogProvider";
import { formatINR } from "@/lib/utils";
import type { CartItem, CustomerDetails, PaymentMethod } from "@/lib/types";

export default function StepReview({
  items,
  subtotal,
  shippingFee = 0,
  customer,
  paymentMethod = "cod",
}: {
  items: CartItem[];
  /** Merchandise subtotal; total = subtotal + shippingFee. */
  subtotal: number;
  shippingFee?: number;
  customer: CustomerDetails;
  paymentMethod?: PaymentMethod;
}) {
  const { getProduct } = useProductCatalog();
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-3 text-sm font-medium text-moss">Items</h3>
        <div className="divide-y divide-moss/15 rounded-2xl bg-white/60 px-5 ring-1 ring-leaf-deep/8">
          {items.map((item) => {
            const product = getProduct(item.slug);
            if (!product) return null;
            return (
              <div key={item.slug} className="flex items-center gap-4 py-3">
                <div className="relative h-12 w-12 overflow-hidden rounded-lg bg-kraft">
                  <Image src={product.image} alt={product.name} fill className="object-cover" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-leaf-deep">{product.name}</p>
                  <p className="text-xs text-moss">× {item.qty}</p>
                </div>
                <span className="text-sm font-medium text-leaf-deep">
                  {formatINR(product.price * item.qty)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-medium text-moss">Deliver to</h3>
        <div className="rounded-2xl bg-white/60 px-5 py-4 text-sm text-leaf-deep ring-1 ring-leaf-deep/8">
          <p className="font-medium">{customer.name}</p>
          <p className="text-moss">
            {customer.address}, {customer.city}, {customer.state} — {customer.pincode}
          </p>
          <p className="mt-1 text-moss">{customer.email} · {customer.phone}</p>
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-medium text-moss">Payment</h3>
        <div className="rounded-2xl bg-white/60 px-5 py-4 text-sm text-leaf-deep ring-1 ring-leaf-deep/8">
          {paymentMethod === "cod" ? "Cash on Delivery (COD) — pay on delivery" : "Card"}
        </div>
      </div>

      <div className="space-y-1 rounded-2xl bg-kraft px-5 py-4 text-sm">
        <p className="flex justify-between"><span className="text-moss">Subtotal</span><span>{formatINR(subtotal)}</span></p>
        <p className="flex justify-between"><span className="text-moss">Shipping</span><span>{shippingFee > 0 ? formatINR(shippingFee) : "Free"}</span></p>
        <p className="flex items-center justify-between border-t border-leaf-deep/10 pt-2">
          <span className="font-medium text-leaf-deep">Total</span>
          <span className="font-display text-xl font-semibold text-leaf-deep">
            {formatINR(subtotal + shippingFee)}
          </span>
        </p>
      </div>
    </div>
  );
}
