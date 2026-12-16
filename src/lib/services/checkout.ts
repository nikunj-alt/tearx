import type { CartItem, CustomerDetails, Order, PaymentMethod } from "../types";

/**
 * Order-building is isolated here so a real payment gateway / database can
 * slot in later without touching the UI. `placeOrder` persists through the
 * server-side /api/checkout route (which authenticates the caller via the
 * httpOnly session cookie), so no client-side code talks to the orders table.
 */

/** `subtotal` is the total charged (merchandise + shipping), matching the
 *  stored column; the server recomputes all of it and ignores these. */
export function buildOrderFromCart(
  items: CartItem[],
  customer: CustomerDetails,
  subtotal: number,
  paymentMethod: PaymentMethod = "cod",
  breakdown?: { merchandiseSubtotal: number; shippingFee: number },
): Omit<Order, "id" | "createdAt"> {
  return {
    items,
    subtotal,
    ...breakdown,
    customer,
    status: "pending",
    deliveryDate: null,
    paymentMethod,
  };
}

// One idempotency key per distinct checkout attempt: a double-click or a
// retry of the same cart+customer reuses the key, so the server returns the
// original order instead of creating a duplicate. A changed cart/customer
// (or a completed order) starts a fresh key.
let pendingAttempt: { fingerprint: string; key: string } | null = null;

function idempotencyKeyFor(order: Omit<Order, "id" | "createdAt">): string {
  const fingerprint = JSON.stringify({ items: order.items, customer: order.customer, paymentMethod: order.paymentMethod });
  if (!pendingAttempt || pendingAttempt.fingerprint !== fingerprint) {
    pendingAttempt = { fingerprint, key: crypto.randomUUID() };
  }
  return pendingAttempt.key;
}

export async function placeOrder(order: Omit<Order, "id" | "createdAt">, turnstileToken?: string | null): Promise<Order> {
  // SIMULATED payment — no real charge. The order is recorded by the server.
  await new Promise((resolve) => setTimeout(resolve, 600));

  const res = await fetch("/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: order.items,
      subtotal: order.subtotal,
      customer: order.customer,
      paymentMethod: order.paymentMethod ?? "cod",
      idempotencyKey: idempotencyKeyFor(order),
      ...(turnstileToken ? { turnstileToken } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { order?: Order; error?: string };
  if (!res.ok || !data.order) {
    throw new Error(data.error || "Could not place your order.");
  }
  pendingAttempt = null;
  return data.order;
}
