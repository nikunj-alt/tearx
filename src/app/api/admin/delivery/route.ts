import { NextResponse } from "next/server";
import { getAdminIdentity } from "@/lib/server/admin-role";
import { getSupabaseServer } from "@/lib/services/supabase-server";
// Admin console for delivery partners: approve/reject, set earnings formula.
export async function GET() {
  const id = await getAdminIdentity();
  if (!id.adminUserId) return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
  const db = getSupabaseServer();
  const [partners, config, deliveries] = await Promise.all([
    db.from("tearx_delivery_partners").select("*").order("created_at", { ascending: false }),
    db.from("tearx_delivery_config").select("*").maybeSingle(),
    db.from("tearx_deliveries").select("id,order_id,kind,status,partner_id,created_at,completed_at").order("created_at", { ascending: false }).limit(100),
  ]);
  return NextResponse.json({ ok: true, partners: partners.data || [], config: config.data, deliveries: deliveries.data || [] });
}
export async function POST(req: Request) {
  const id = await getAdminIdentity();
  if (!id.adminUserId) return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
  let b: Record<string, unknown> = {}; try { b = await req.json(); } catch {}
  const db = getSupabaseServer();
  if (b.action === "set_approval" && typeof b.partnerId === "string" &&
      ["approved", "rejected", "pending"].includes(String(b.status))) {
    const { error } = await db.from("tearx_delivery_partners")
      .update({ approval_status: b.status }).eq("id", b.partnerId);
    if (error) return NextResponse.json({ ok: false, error: "Update failed." }, { status: 500 });
    await db.from("tearx_notifications").insert({ recipient_auth_id: b.partnerId, kind: "delivery_approval",
      title: "Delivery partner update", body: `Your delivery partner account is now ${b.status}.`,
      entity_type: "delivery_partner", entity_id: b.partnerId });
    await db.from("tearx_ecosystem_audit").insert({ action: "delivery_approval", entity_type: "delivery_partner",
      entity_id: b.partnerId, summary: `Approval -> ${b.status}` });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "set_config") {
    const base = Math.max(0, Math.floor(Number(b.base_paise) || 0));
    const perKm = Math.max(0, Math.floor(Number(b.per_km_paise) || 0));
    const { error } = await db.from("tearx_delivery_config")
      .update({ base_paise: base, per_km_paise: perKm, updated_at: new Date().toISOString() }).eq("id", true);
    if (error) return NextResponse.json({ ok: false, error: "Update failed." }, { status: 500 });
    return NextResponse.json({ ok: true, base_paise: base, per_km_paise: perKm });
  }
  return NextResponse.json({ ok: false, error: "Unknown action." }, { status: 400 });
}
