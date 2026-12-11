import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";

/**
 * GET /api/admin/stats
 * Lightweight headline numbers for the admin dashboard's overview, in the
 * style of StuVity. Gated by the same database-role adminGuard().
 */
export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;

  try {
    const db = getSupabaseServer();
    const [ordersRes, contactsRes, productsRes] = await Promise.all([
      db.from("ecobrew_orders").select("*", { count: "exact", head: true }),
      db.from("ecobrew_contacts").select("*", { count: "exact", head: true }),
      db.from("ecobrew_products").select("*", { count: "exact", head: true }),
    ]);
    const failed = [ordersRes, contactsRes, productsRes].find((r) => r.error);
    if (failed?.error) {
      // A failed count is not a zero: surface it instead of a false dashboard.
      console.error("admin stats query error:", failed.error.message);
      return NextResponse.json({ ok: false, error: "Could not load stats." }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      stats: {
        orders: ordersRes.count ?? 0,
        contacts: contactsRes.count ?? 0,
        products: productsRes.count ?? 0,
      },
    });
  } catch (e) {
    console.error("admin stats error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
