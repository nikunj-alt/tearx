import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import type { VendorSubmissions } from "@/lib/types";

/**
 * Read-only TeaRX Vendors submissions for the admin panel.
 *
 * The three tables are public insert-only (anon/authenticated have no
 * SELECT); phone numbers reach the browser only here, after adminGuard
 * has verified a signed-in database admin, via the existing server-only
 * Supabase client. No write handler: statuses are shown, never changed.
 */
const LIMIT = 500;
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const db = getSupabaseServer();
    const [signups, collections, retailers] = await Promise.all([
      db.from("tearx_vendor_signups")
        .select("id, reference, full_name, stall_name, phone, area, city, daily_quantity, collection_time, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_collection_requests")
        .select("id, reference, full_name, phone, area, ready_quantity, preferred_date, preferred_time, notes, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_retailer_enquiries")
        .select("id, reference, full_name, business_name, business_type, phone, email, area, interest, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
    ]);
    const failed = [signups, collections, retailers].find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json({ ok: false, error: failed.error.message }, { status: 500, ...noStore });
    }
    const vendors: VendorSubmissions = {
      signups: (signups.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, stallName: r.stall_name,
        phone: r.phone, area: r.area, city: r.city, dailyQuantity: r.daily_quantity,
        collectionTime: r.collection_time, status: r.status, createdAt: r.created_at,
      })),
      collections: (collections.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, phone: r.phone,
        area: r.area, readyQuantity: r.ready_quantity, preferredDate: r.preferred_date,
        preferredTime: r.preferred_time, notes: r.notes, status: r.status, createdAt: r.created_at,
      })),
      retailers: (retailers.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, businessName: r.business_name,
        businessType: r.business_type, phone: r.phone, email: r.email, area: r.area,
        interest: r.interest, status: r.status, createdAt: r.created_at,
      })),
      counts: {
        signups: signups.count ?? signups.data?.length ?? 0,
        collections: collections.count ?? collections.data?.length ?? 0,
        retailers: retailers.count ?? retailers.data?.length ?? 0,
      },
    };
    return NextResponse.json({ ok: true, vendors }, noStore);
  } catch {
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500, ...noStore });
  }
}
