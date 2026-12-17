import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { validateAddress } from "@/lib/ecosystem";

// Unified ecosystem for the signed-in TeaRX account: roles, notifications
// and saved addresses from the same ECOBREW database the vendors portal
// uses. Guest requests are refused; rows are scoped to the session user.
export async function GET() {
  const user = await getSessionUser();
  if (!user?.sub) return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  const db = getSupabaseServer();
  const [roles, notifications, addresses] = await Promise.all([
    db.from("tearx_user_roles").select("role,source,created_at").eq("auth_user_id", user.sub),
    db.from("tearx_notifications")
      .select("id,kind,title,body,entity_type,entity_id,read_at,created_at")
      .or(`recipient_auth_id.eq.${user.sub},recipient_email.eq.${user.email}`)
      .order("created_at", { ascending: false }).limit(50),
    db.from("tearx_addresses")
      .select("id,label,line,city,state,pincode,phone,is_default,created_at")
      .eq("auth_user_id", user.sub).order("is_default", { ascending: false }),
  ]);
  if (roles.error || notifications.error || addresses.error) {
    return NextResponse.json({ ok: false, error: "Could not load ecosystem." }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    roles: (roles.data || []).map((r) => r.role),
    notifications: notifications.data || [],
    addresses: addresses.data || [],
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user?.sub) return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* handled below */ }
  const db = getSupabaseServer();
  if (body.action === "add_address") {
    const address = validateAddress(body.address);
    if (!address) return NextResponse.json({ ok: false, error: "Invalid address." }, { status: 400 });
    if (address.is_default) {
      await db.from("tearx_addresses").update({ is_default: false }).eq("auth_user_id", user.sub);
    }
    const { data, error } = await db.from("tearx_addresses")
      .insert({ ...address, auth_user_id: user.sub }).select("id").single();
    if (error) return NextResponse.json({ ok: false, error: "Could not save address." }, { status: 500 });
    await db.from("tearx_ecosystem_audit").insert({
      actor_auth_id: user.sub, action: "address_added", entity_type: "address",
      entity_id: data.id, summary: "Saved address added",
    });
    return NextResponse.json({ ok: true, id: data.id }, { status: 201 });
  }
  if (body.action === "mark_notification_read" && typeof body.id === "string") {
    const { error } = await db.from("tearx_notifications")
      .update({ read_at: new Date().toISOString() }).eq("id", body.id)
      .or(`recipient_auth_id.eq.${user.sub},recipient_email.eq.${user.email}`);
    if (error) return NextResponse.json({ ok: false, error: "Could not update." }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: false, error: "Unknown action." }, { status: 400 });
}
