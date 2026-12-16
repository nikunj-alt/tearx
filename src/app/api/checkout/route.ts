import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { getAccountSession } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { ensureUserRow, resolveRequestUserId } from "@/lib/server/users";
import {
  mergeCartItems,
  sanitizeOrderItems,
  sanitizeOrderStatus,
  validateCustomer,
  MAX_CART_SUBTOTAL_INR,
} from "@/lib/validation";
import type { CustomerDetails, PaymentMethod } from "@/lib/types";
import { sendOrderConfirmationEmail } from "@/lib/server/email";
import { getSiteContent } from "@/lib/server/site-content";
import { verifyTurnstileToken } from "@/lib/server/turnstile";
import { clientIp } from "@/lib/server/rate-limit";
import {
  availablePaymentMethods,
  effectiveInStock,
  findStockShortage,
  orderBreakdown,
  orderTotals,
  paymentMethodEnabled,
  sanitizeStockCount,
  storeRulesFromContent,
} from "@/lib/store-rules";

function generateOrderId(): string {
  return `ECB-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

interface OrderRowShape {
  id: string;
  user_id: string;
  items: unknown;
  subtotal: number;
  customer: CustomerDetails & {
    paymentMethod?: PaymentMethod;
    merchandiseSubtotal?: number;
    shippingFee?: number;
  };
  payment_method?: PaymentMethod | null;
  created_at: string;
  status: string;
  delivery_date: string | null;
}

function orderResponse(row: OrderRowShape) {
  return NextResponse.json({
    ok: true,
    order: {
      id: row.id,
      userId: row.user_id,
      items: sanitizeOrderItems(row.items),
      subtotal: Number(row.subtotal),
      ...orderBreakdown(row.customer),
      customer: row.customer,
      createdAt: row.created_at,
      status: sanitizeOrderStatus(row.status),
      deliveryDate: row.delivery_date ?? null,
      paymentMethod: row.payment_method ?? row.customer?.paymentMethod ?? "card",
    },
  });
}

export async function POST(req: NextRequest) {
  // Set once stock is decremented, cleared once the order is stored, so an
  // unexpected throw in between still gives the units back (catch below).
  let pendingRestock: (() => Promise<void>) | null = null;
  try {
    const body = (await req.json().catch(() => ({}))) as {
      items?: unknown;
      customer?: Partial<CustomerDetails>;
      paymentMethod?: unknown;
      idempotencyKey?: unknown;
      turnstileToken?: unknown;
    };

    const items = mergeCartItems(body.items);
    if (!items) {
      return NextResponse.json(
        { ok: false, error: "Your cart is empty or contains invalid quantities." },
        { status: 400 },
      );
    }
    const paymentMethod: PaymentMethod =
      body.paymentMethod === "cod" ? "cod" : body.paymentMethod === "card" || body.paymentMethod === undefined ? "card" : "cod";
    if (body.paymentMethod !== undefined && body.paymentMethod !== "cod" && body.paymentMethod !== "card") {
      return NextResponse.json({ ok: false, error: "Invalid payment method." }, { status: 400 });
    }
    const customer = validateCustomer(body.customer);
    if (!customer) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Complete shipping details are required, with a valid email, Indian mobile number and 6-digit pincode.",
        },
        { status: 400 },
      );
    }
    const idempotencyKey =
      typeof body.idempotencyKey === "string" &&
      IDEMPOTENCY_KEY_RE.test(body.idempotencyKey)
        ? body.idempotencyKey
        : null;
    if (body.idempotencyKey !== undefined && !idempotencyKey) {
      return NextResponse.json(
        { ok: false, error: "Invalid idempotency key." },
        { status: 400 },
      );
    }

    if (!isSupabaseServerConfigured()) {
      return NextResponse.json(
        { ok: false, error: "Server is not configured." },
        { status: 500 },
      );
    }

    // Server-verified identity: local account cookie first, then Google
    // session resolved by auth id (never an email-derived id).
    const account = await getAccountSession();
    const google = await getSessionUser();
    const userId = await resolveRequestUserId(account, google);
    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "An account is required to place an order." },
        { status: 401 },
      );
    }

    const sb = getSupabaseServer();

    // Idempotent replay: a retried/double-submitted checkout returns the
    // original order instead of creating a duplicate. If the
    // idempotency_key column does not exist yet (migration pending), this
    // lookup errors and we proceed without dedupe rather than failing.
    if (idempotencyKey) {
      const { data: existing, error: lookupError } = await sb
        .from("ecobrew_orders")
        .select("*")
        .eq("user_id", userId)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (!lookupError && existing) {
        return orderResponse(existing as OrderRowShape);
      }
      if (lookupError) {
        console.warn(
          "checkout idempotency lookup unavailable (run the latest Supabase migration):",
          lookupError.message,
        );
      }
    }

    const verification = await verifyTurnstileToken({ secret: process.env.TURNSTILE_SECRET_KEY, token: body.turnstileToken, remoteIp: clientIp(req) });
    if (!verification.ok) {
      return NextResponse.json({ ok: false, error: "Please complete the verification, then try again." }, { status: verification.reason === "unavailable" ? 503 : 400 });
    }

    // Store rules, enforced server-side (defaults: both methods on, free
    // shipping). Checked after the idempotent replay above, so retrying an
    // already-placed order still returns it even if the store has since
    // closed or changed its fees.
    const rules = storeRulesFromContent(await getSiteContent());
    if (availablePaymentMethods(rules).length === 0) {
      return NextResponse.json(
        { ok: false, error: "Checkout is currently unavailable — no payment method is enabled. Please try again later." },
        { status: 400 },
      );
    }
    if (!paymentMethodEnabled(paymentMethod, rules)) {
      return NextResponse.json(
        { ok: false, error: paymentMethod === "cod" ? "Cash on Delivery is currently unavailable." : "Card payment is currently unavailable." },
        { status: 400 },
      );
    }

    // Defense-in-depth: make sure the FK target row exists for local accounts.
    if (account) {
      await ensureUserRow({ userId, name: account.name, email: account.email });
    }

    // Server-side validation: load products from the DB and recompute the
    // total. Never trust the client-sent subtotal.
    const slugs = items.map((i) => i.slug);
    type ProductLookupRow = {
      slug: string; name: string | null; price: number;
      in_stock: boolean; stock_count?: unknown;
    };
    let rows: ProductLookupRow[] | null;
    let rowsError: { code?: string; message: string } | null;
    ({ data: rows, error: rowsError } = await sb
      .from("ecobrew_products")
      .select("slug, name, price, in_stock, stock_count")
      .in("slug", slugs));
    if (rowsError && (rowsError.code === "42703" || rowsError.code === "PGRST204")) {
      // stock_count not migrated yet: no tracked counts can exist, so every
      // product is untracked and the in_stock flag decides, as before.
      console.warn("checkout stock_count unavailable (run the Phase 2 migration):", rowsError.message);
      ({ data: rows, error: rowsError } = await sb
        .from("ecobrew_products")
        .select("slug, name, price, in_stock")
        .in("slug", slugs));
    }

    if (rowsError) {
      console.error("checkout product lookup error:", rowsError.message);
      return NextResponse.json(
        { ok: false, error: "Could not verify your cart. Please try again." },
        { status: 500 },
      );
    }
    const bySlug = new Map<string, { name: string; price: number; inStock: boolean; stockCount: number | null }>();
    for (const row of rows ?? []) {
      const stockCount = sanitizeStockCount(row.stock_count);
      bySlug.set(row.slug, {
        name: row.name ?? row.slug,
        price: Number(row.price),
        inStock: effectiveInStock(row.in_stock !== false, stockCount),
        stockCount,
      });
    }
    for (const item of items) {
      const product = bySlug.get(item.slug);
      if (!product || !Number.isFinite(product.price) || product.price <= 0) {
        return NextResponse.json(
          { ok: false, error: `Unknown product: ${item.slug}` },
          { status: 400 },
        );
      }
      if (!product.inStock) {
        return NextResponse.json(
          { ok: false, error: `"${item.slug}" is out of stock.` },
          { status: 409 },
        );
      }
    }
    const shortage = findStockShortage(
      items,
      new Map([...bySlug].map(([slug, p]) => [slug, p.stockCount])),
    );
    if (shortage) {
      return NextResponse.json(
        { ok: false, error: `Only ${shortage.available} of "${bySlug.get(shortage.slug)!.name}" left in stock — please reduce the quantity.` },
        { status: 409 },
      );
    }
    const merchandiseSubtotal =
      Math.round(
        items.reduce((sum, it) => sum + bySlug.get(it.slug)!.price * it.qty, 0) * 100,
      ) / 100;
    // Shipping from the admin rules; `subtotal` stored below is the total
    // charged (see store-rules.ts), breakdown in the customer JSON.
    const totals = orderTotals(merchandiseSubtotal, rules);
    if (merchandiseSubtotal > MAX_CART_SUBTOTAL_INR || totals.total > MAX_CART_SUBTOTAL_INR) {
      return NextResponse.json(
        { ok: false, error: "Order total exceeds the maximum allowed." },
        { status: 400 },
      );
    }

    // Atomic stock decrement (row locks, all-or-nothing in the RPC) before
    // the insert, only when something is tracked. If the RPC is missing or
    // errors we fail the checkout rather than oversell; any insert failure
    // below restocks exactly what was taken.
    const hasTracked = items.some((it) => bySlug.get(it.slug)!.stockCount !== null);
    let stockTaken = false;
    const restock = async () => {
      if (!stockTaken) return;
      stockTaken = false;
      const { error: restockError } = await sb.rpc("tearx_restock_stock", { p_items: items });
      if (restockError) {
        console.error("checkout RESTOCK FAILED (stock counts need manual correction):", restockError.message, items);
      }
    };
    if (hasTracked) {
      const { data: stockResult, error: stockError } = await sb.rpc("tearx_decrement_stock", { p_items: items });
      if (stockError) {
        console.error("checkout stock decrement error:", stockError.message);
        return NextResponse.json(
          { ok: false, error: "Could not verify stock. Please try again." },
          { status: 500 },
        );
      }
      const result = stockResult as { ok?: boolean; slug?: string; available?: number } | null;
      if (!result?.ok) {
        const name = result?.slug ? (bySlug.get(result.slug)?.name ?? result.slug) : "an item";
        return NextResponse.json(
          { ok: false, error: `Only ${result?.available ?? 0} of "${name}" left in stock — please reduce the quantity.` },
          { status: 409 },
        );
      }
      stockTaken = true;
      pendingRestock = restock;
    }

    const order: OrderRowShape & { idempotency_key?: string } = {
      id: generateOrderId(),
      user_id: userId,
      items,
      subtotal: totals.total,
      customer: {
        ...customer,
        paymentMethod,
        merchandiseSubtotal: totals.merchandiseSubtotal,
        shippingFee: totals.shippingFee,
      },
      payment_method: paymentMethod,
      created_at: new Date().toISOString(),
      status: "pending",
      delivery_date: null,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    };

    let { error } = await sb.from("ecobrew_orders").insert([order]);
    if (error && (error.code === "42703" || error.code === "PGRST204")) {
      // payment_method / idempotency_key column not migrated yet: retry
      // without them (payment method still recorded in customer JSON).
      const { payment_method: _pm, idempotency_key: _ik, ...withoutNewCols } = order;
      void _pm; void _ik;
      ({ error } = await sb.from("ecobrew_orders").insert([withoutNewCols]));
    }
    if (error) {
      if (error.code === "23505" && idempotencyKey) {
        // Lost a race with a concurrent identical submit: return the winner.
        const { data: existing } = await sb
          .from("ecobrew_orders")
          .select("*")
          .eq("user_id", userId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        // The winner already took its stock; give this attempt's back.
        await restock();
        if (existing) return orderResponse(existing as OrderRowShape);
      } else {
        await restock();
      }
      console.error("checkout insert error:", error.message);
      return NextResponse.json(
        { ok: false, error: "Could not place your order. Please try again." },
        { status: 500 },
      );
    }

    pendingRestock = null; // order stored: the stock is legitimately sold
    await sendOrderConfirmationEmail({
      to: customer.email,
      orderId: order.id,
      customerName: customer.name,
      items: items.map((it) => ({
        name: bySlug.get(it.slug)!.name,
        qty: it.qty,
        price: bySlug.get(it.slug)!.price,
      })),
      total: totals.total,
      merchandiseSubtotal: totals.merchandiseSubtotal,
      shippingFee: totals.shippingFee,
      paymentMethod,
    });

    return orderResponse(order);
  } catch (e) {
    await pendingRestock?.().catch(() => { /* already logged in restock */ });
    console.error("checkout error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
