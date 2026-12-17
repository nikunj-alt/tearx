import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getAdminIdentity } from "@/lib/server/admin-role";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { UUID_RE } from "@/lib/validation";

const noStore = { headers: { "Cache-Control": "no-store" } };
const APPROVALS = new Set(["pending", "approved", "rejected"]);

export interface AdminDeliveryData {
  partners: Array<{
    id: string;
    fullName: string;
    phone: string;
    vehicle: string | null;
    area: string | null;
    city: string | null;
    approvalStatus: string;
    isOnline: boolean;
    createdAt: string;
  }>;
  config: { basePaise: number; perKmPaise: number; updatedAt: string | null };
  deliveries: Array<{
    id: string;
    orderId: string | null;
    kind: string;
    status: string;
    partnerId: string | null;
    verifyCode: string | null;
    distanceKm: number | null;
    createdAt: string;
    completedAt: string | null;
  }>;
}

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const db = getSupabaseServer();
    const [partners, cfg, deliveries] = await Promise.all([
      db.from("tearx_delivery_partners")
        .select("id, full_name, phone, vehicle, area, city, approval_status, is_online, created_at")
        .order("created_at", { ascending: false }).limit(200),
      db.from("tearx_delivery_config")
        .select("base_paise, per_km_paise, updated_at")
        .eq("id", true).maybeSingle(),
      db.from("tearx_deliveries")
        .select("id, order_id, kind, status, partner_id, verify_code, distance_km, created_at, completed_at")
        .order("created_at", { ascending: false }).limit(200),
    ]);
    const err = [partners, cfg, deliveries].find((r) => r.error)?.error;
    if (err) return NextResponse.json({ ok: false, error: err.message }, { status: 500, ...noStore });
    const delivery: AdminDeliveryData = {
      partners: (partners.data || []).map((r) => ({
        id: String(r.id),
        fullName: String(r.full_name || ""),
        phone: String(r.phone || ""),
        vehicle: r.vehicle ? String(r.vehicle) : null,
        area: r.area ? String(r.area) : null,
        city: r.city ? String(r.city) : null,
        approvalStatus: String(r.approval_status || "pending"),
        isOnline: r.is_online === true,
        createdAt: String(r.created_at || ""),
      })),
      config: {
        basePaise: Number(cfg.data?.base_paise ?? 0),
        perKmPaise: Number(cfg.data?.per_km_paise ?? 0),
        updatedAt: cfg.data?.updated_at ? String(cfg.data.updated_at) : null,
      },
      deliveries: (deliveries.data || []).map((d) => ({
        id: String(d.id),
        orderId: d.order_id ? String(d.order_id) : null,
        kind: String(d.kind || "customer_delivery"),
        status: String(d.status || "pending"),
        partnerId: d.partner_id ? String(d.partner_id) : null,
        verifyCode: d.verify_code ? String(d.verify_code) : null,
        distanceKm: d.distance_km === null || d.distance_km === undefined ? null : Number(d.distance_km),
        createdAt: String(d.created_at || ""),
        completedAt: d.completed_at ? String(d.completed_at) : null,
      })),
    };
    return NextResponse.json(
      {
        ok: true,
        delivery,
        partners: partners.data || [],
        config: cfg.data || null,
        deliveries: deliveries.data || [],
      },
      noStore,
    );
  } catch (e) {
    console.error("admin delivery GET error:", e);
    return NextResponse.json({ ok: false, error: "Could not load delivery data." }, { status: 500, ...noStore });
  }
}

export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400, ...noStore });
  }
  const db = getSupabaseServer();
  const identity = await getAdminIdentity().catch(() => null);
  const actor = identity?.adminUserId || "admin";

  try {
    if (body.action === "partner:approval" || body.action === "set_approval") {
      const id = String(body.id || body.partnerId || "");
      const status = String(body.status || "");
      if (!UUID_RE.test(id) || !APPROVALS.has(status)) {
        return NextResponse.json({ ok: false, error: "Invalid partner or status." }, { status: 400, ...noStore });
      }
      const patch = status === "approved"
        ? { approval_status: status }
        : { approval_status: status, is_online: false };
      const { error } = await db.from("tearx_delivery_partners").update(patch).eq("id", id);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500, ...noStore });
      await db.from("tearx_notifications").insert({
        recipient_auth_id: id,
        kind: "delivery_approval",
        title: "Delivery partner status update",
        body: `Your TeaRX Delivery Partner application is now ${status}.`,
        entity_type: "delivery_partner",
        entity_id: id,
      });
      await db.from("tearx_ecosystem_audit").insert({
        action: "delivery_partner_approval",
        entity_type: "delivery_partner",
        entity_id: id,
        summary: `${actor} set delivery partner approval -> ${status}`,
      });
      return NextResponse.json({ ok: true }, noStore);
    }

    if (body.action === "config:update" || body.action === "set_config") {
      const basePaise = Math.round(Number(body.basePaise ?? body.base_paise));
      const perKmPaise = Math.round(Number(body.perKmPaise ?? body.per_km_paise));
      if (!Number.isFinite(basePaise) || basePaise < 0 || basePaise > 1000000
          || !Number.isFinite(perKmPaise) || perKmPaise < 0 || perKmPaise > 500000) {
        return NextResponse.json({ ok: false, error: "Invalid payout configuration." }, { status: 400, ...noStore });
      }
      const { error } = await db.from("tearx_delivery_config")
        .upsert({ id: true, base_paise: basePaise, per_km_paise: perKmPaise, updated_at: new Date().toISOString() });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500, ...noStore });
      return NextResponse.json({ ok: true, base_paise: basePaise, per_km_paise: perKmPaise }, noStore);
    }

    if (body.action === "delivery:update") {
      const id = String(body.id || "");
      if (!UUID_RE.test(id)) {
        return NextResponse.json({ ok: false, error: "Invalid delivery id." }, { status: 400, ...noStore });
      }
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.verifyCode === "string" && body.verifyCode.trim()) {
        const code = body.verifyCode.trim();
        if (!/^\d{6}$/.test(code)) {
          return NextResponse.json({ ok: false, error: "Verify code must be 6 digits." }, { status: 400, ...noStore });
        }
        patch.verify_code = code;
      }
      if (body.distanceKm !== undefined && body.distanceKm !== null && body.distanceKm !== "") {
        const dist = Number(body.distanceKm);
        if (!Number.isFinite(dist) || dist < 0 || dist > 5000) {
          return NextResponse.json({ ok: false, error: "Invalid distance." }, { status: 400, ...noStore });
        }
        patch.distance_km = dist;
      }
      const { error } = await db.from("tearx_deliveries").update(patch).eq("id", id);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500, ...noStore });
      return NextResponse.json({ ok: true }, noStore);
    }

    return NextResponse.json({ ok: false, error: "Unknown action." }, { status: 400, ...noStore });
  } catch (e) {
    console.error("admin delivery POST error:", e);
    return NextResponse.json({ ok: false, error: "Could not save delivery update." }, { status: 500, ...noStore });
  }
}
