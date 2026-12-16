"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useProductCatalog } from "@/components/product/ProductCatalogProvider";
import { formatINR } from "@/lib/utils";
import type { Order } from "@/lib/types";
import Container from "@/components/layout/Container";
import Button from "@/components/ui/Button";
import { CheckIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";

export default function OrderConfirmationPage() {
  const [order, setOrder] = useState<Order | null>(null);
  const { getProduct } = useProductCatalog();

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem("tearx-last-order");
      if (raw) {
        Promise.resolve().then(() => setOrder(JSON.parse(raw) as Order));
      }
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <Container className="py-16 sm:py-24">
      {!order ? (
        <div className="mx-auto max-w-lg rounded-biophilic shadow-soft ring-1 ring-leaf-deep/8 bg-white/70 p-8 text-center">
          <BrandLogo className="mx-auto mb-4 h-16 w-16 ring-2 ring-leaf-deep/15 shadow-soft" sizes="64px" />
          <h1 className="text-2xl text-leaf-deep">No recent order found</h1>
          <p className="mt-2 text-moss">
            You haven&apos;t placed a (simulated) order yet on this device.
          </p>
          <Link href="/products" className="mt-6 inline-block">
            <Button>Browse products</Button>
          </Link>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <div className="flex flex-col items-start gap-4 rounded-biophilic bg-leaf-deep p-8 text-[#EDF1EC] shadow-natural">
            <div className="flex w-full items-center justify-between">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#176B52]">
                <CheckIcon className="h-6 w-6" />
              </span>
              <BrandLogo className="h-12 w-12 ring-2 ring-white/30 shadow-soft" sizes="48px" />
            </div>
            <div>
              <h1 className="text-3xl font-medium">Thank you! Order placed</h1>
              <p className="mt-2 text-[#EDF1EC]/80">
                Your order has been confirmed — a receipt is on its way to your email.
              </p>
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <p className="text-[#EDF1EC]/70">Order number</p>
                <p className="selectable font-medium">{order.id}</p>
              </div>
              {order.userId && (
                <div>
                  <p className="text-[#EDF1EC]/70">Account</p>
                  <p className="font-medium">@{order.userId}</p>
                </div>
              )}
              <div>
                <p className="text-[#EDF1EC]/70">Placed on</p>
                <p className="font-medium">
                  {new Date(order.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 rounded-biophilic shadow-soft ring-1 ring-leaf-deep/8 bg-white/70 p-6 sm:p-8">
            <h2 className="mb-4 text-lg font-medium text-leaf-deep">Items</h2>
            <div className="divide-y divide-moss/15">
              {order.items.map((item) => {
                const product = getProduct(item.slug);
                if (!product) return null;
                return (
                  <div key={item.slug} className="flex items-center gap-4 py-3">
                    <div className="relative h-14 w-14 overflow-hidden rounded-xl bg-kraft">
                      <Image src={product.image} alt={product.name} fill className="object-cover" />
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-leaf-deep">{product.name}</p>
                      <p className="text-sm text-moss">× {item.qty}</p>
                    </div>
                    <span className="font-medium text-leaf-deep">
                      {formatINR(product.price * item.qty)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-moss/15 pt-4">
              <span className="font-medium text-leaf-deep">Subtotal</span>
              <span className="font-display text-xl font-semibold text-leaf-deep">
                {formatINR(order.subtotal)}
              </span>
            </div>
            <div className="mt-6 rounded-2xl bg-kraft p-5 text-sm">
              <p className="font-medium text-leaf-deep">Deliver to</p>
              <p className="mt-1 text-moss">
                {order.customer.name} — {order.customer.address}, {order.customer.city},{" "}
                {order.customer.state} {order.customer.pincode}
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/products" className="flex-1">
              <Button fullWidth size="lg">Continue shopping</Button>
            </Link>
            <Link href="/" className="flex-1">
              <Button fullWidth size="lg" variant="outline">Back to home</Button>
            </Link>
          </div>
        </div>
      )}
    </Container>
  );
}
