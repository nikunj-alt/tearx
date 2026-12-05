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
    const [{ count: orders }, { count: contacts }, { count: products }] =
      await Promise.all([
        db.from("ecobrew_orders").select("*", { count: "exact", head: true }),
        db.from("ecobrew_contacts").select("*", { count: "exact", head: true }),
        db.from("ecobrew_products").select("*", { count: "exact", head: true }),
      ]);

    return NextResponse.json({
      ok: true,
      stats: {
        orders: orders ?? 0,
        contacts: contacts ?? 0,
        products: products ?? 0,
      },
    });
  } catch (e) {
    console.error("admin stats error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
