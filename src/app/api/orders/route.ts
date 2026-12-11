import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { getAccountSession } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { resolveRequestUserId } from "@/lib/server/users";
import type { Order } from "@/lib/types";
import { sanitizeOrderItems, sanitizeOrderStatus } from "@/lib/validation";
import type { OrderRow } from "@/lib/supabase-types";
import { orderBreakdown } from "@/lib/store-rules";

function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    userId: row.user_id ?? undefined,
    items: sanitizeOrderItems(row.items),
    subtotal: Number(row.subtotal ?? 0),
    ...orderBreakdown(row.customer),
    customer: row.customer ?? {},
    createdAt: row.created_at,
    status: sanitizeOrderStatus(row.status),
    deliveryDate: row.delivery_date ?? null,
    paymentMethod: row.payment_method ?? row.customer?.paymentMethod ?? undefined,
  };
}

export async function GET() {
  const account = await getAccountSession();
  const google = await getSessionUser();
  const userId = await resolveRequestUserId(account, google);
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }
  try {
    const { data, error } = await getSupabaseServer()
      .from("ecobrew_orders")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("orders fetch error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not load orders." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, orders: (data || []).map(mapOrder) });
  } catch {
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
