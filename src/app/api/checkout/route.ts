import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { getAccountSession } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { ensureUserRow, resolveRequestUserId } from "@/lib/server/users";
import { mergeCartItems, validateCustomer, MAX_CART_SUBTOTAL_INR } from "@/lib/validation";
import type { CustomerDetails } from "@/lib/types";

function generateOrderId(): string {
  return `ECB-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

interface OrderRowShape {
  id: string;
  user_id: string;
  items: unknown;
  subtotal: number;
  customer: CustomerDetails;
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
      items: row.items,
      subtotal: Number(row.subtotal),
      customer: row.customer,
      createdAt: row.created_at,
      status: row.status,
      deliveryDate: row.delivery_date ?? null,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      items?: unknown;
      customer?: Partial<CustomerDetails>;
      idempotencyKey?: unknown;
    };

    const items = mergeCartItems(body.items);
    if (!items) {
      return NextResponse.json(
        { ok: false, error: "Your cart is empty or contains invalid quantities." },
        { status: 400 },
      );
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

    // Defense-in-depth: make sure the FK target row exists for local accounts.
    if (account) {
      await ensureUserRow({ userId, name: account.name, email: account.email });
    }

    // Server-side validation: load products from the DB and recompute the
    // total. Never trust the client-sent subtotal.
    const slugs = items.map((i) => i.slug);
    const { data: rows, error: rowsError } = await sb
      .from("ecobrew_products")
      .select("slug, price, in_stock")
      .in("slug", slugs);

    if (rowsError) {
      console.error("checkout product lookup error:", rowsError.message);
      return NextResponse.json(
        { ok: false, error: "Could not verify your cart. Please try again." },
        { status: 500 },
      );
    }
    const bySlug = new Map<string, { price: number; inStock: boolean }>();
    for (const row of rows ?? []) {
      bySlug.set(row.slug, { price: Number(row.price), inStock: row.in_stock !== false });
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
    const subtotal =
      Math.round(
        items.reduce((sum, it) => sum + bySlug.get(it.slug)!.price * it.qty, 0) * 100,
      ) / 100;
    if (subtotal > MAX_CART_SUBTOTAL_INR) {
      return NextResponse.json(
        { ok: false, error: "Order total exceeds the maximum allowed." },
        { status: 400 },
      );
    }

    const order: OrderRowShape & { idempotency_key?: string } = {
      id: generateOrderId(),
      user_id: userId,
      items,
      subtotal,
      customer,
      created_at: new Date().toISOString(),
      status: "pending",
      delivery_date: null,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    };

    let { error } = await sb.from("ecobrew_orders").insert([order]);
    if (error && idempotencyKey && (error.code === "42703" || error.code === "PGRST204")) {
      // idempotency_key column not migrated yet: retry without it so
      // checkout keeps working; dedupe activates once the migration runs.
      console.warn("checkout: idempotency_key column missing; inserting without dedupe.");
      const { idempotency_key: _ignored, ...withoutKey } = order;
      void _ignored;
      ({ error } = await sb.from("ecobrew_orders").insert([withoutKey]));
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
        if (existing) return orderResponse(existing as OrderRowShape);
      }
      console.error("checkout insert error:", error.message);
      return NextResponse.json(
        { ok: false, error: "Could not place your order. Please try again." },
        { status: 500 },
      );
    }

    return orderResponse(order);
  } catch (e) {
    console.error("checkout error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
