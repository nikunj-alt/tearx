import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { adminGuard } from "@/lib/server/guards";
import { getSiteContent } from "@/lib/server/site-content";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { CONTENT_KEYS, type ContentKey } from "@/lib/site-content";
import { isValidEmail } from "@/lib/validation";

/**
 * Admin panel data + actions that the older routes don't cover: users
 * (never password hashes), review moderation, editable site content /
 * store settings. Orders, products and contacts reuse their existing
 * guarded routes. Every handler starts with adminGuard() (database role).
 */

const USER_FIELDS =
  "user_id,name,email,phone,city,state,pincode,role,supabase_auth_id,created_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const db = getSupabaseServer();
    const session = await getSessionUser();
    const [users, reviews, content] = await Promise.all([
      db.from("ecobrew_users").select(USER_FIELDS).order("created_at", { ascending: false }),
      db.from("ecobrew_reviews")
        .select("id,user_id,product_slug,rating,body,approved,created_at")
        .order("created_at", { ascending: false }),
      getSiteContent(),
    ]);
    if (users.error) return bad("Could not load users.", 500);
    const rows = (users.data ?? []) as Array<Record<string, unknown>>;
    const nameOf = new Map(rows.map((u) => [String(u.user_id), String(u.name || u.email || u.user_id)]));
    return NextResponse.json({
      ok: true,
      me: rows.find((u) => u.supabase_auth_id === session?.sub)?.user_id ?? null,
      users: rows.map((u) => ({
        userId: u.user_id, name: u.name || "", email: u.email || "",
        phone: u.phone || "", city: u.city || "", state: u.state || "",
        pincode: u.pincode || "", role: u.role === "admin" ? "admin" : "customer",
        googleLinked: Boolean(u.supabase_auth_id), createdAt: u.created_at,
      })),
      // Reviews table errors degrade to an empty list, like the public route.
      reviews: (reviews.error ? [] : (reviews.data ?? [])).map((r: Record<string, unknown>) => ({
        id: r.id, userId: r.user_id, name: nameOf.get(String(r.user_id)) ?? "TeaRX customer",
        productSlug: r.product_slug, rating: r.rating, body: r.body,
        approved: Boolean(r.approved), createdAt: r.created_at,
      })),
      content,
    });
  } catch (e) {
    console.error("admin panel fetch error", e);
    return bad("Server error.", 500);
  }
}

export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return bad("Invalid request.");
  const db = getSupabaseServer();

  try {
    switch (body.action) {
      case "user:role": {
        const userId = typeof body.userId === "string" ? body.userId : "";
        const role = body.role;
        if (!userId || userId.length > 200 || (role !== "admin" && role !== "customer")) {
          return bad("Invalid user or role.");
        }
        const { data, error } = await db.from("ecobrew_users")
          .select("user_id,role,supabase_auth_id");
        if (error || !data) return bad("Could not load users.", 500);
        const target = data.find((u) => u.user_id === userId);
        if (!target) return bad("User not found.", 404);
        const session = await getSessionUser();
        if (role === "customer") {
          if (target.supabase_auth_id && target.supabase_auth_id === session?.sub) {
            return bad("You cannot demote yourself.");
          }
          if (target.role === "admin" && data.filter((u) => u.role === "admin").length <= 1) {
            return bad("Cannot demote the last admin.");
          }
        }
        if (role === "admin" && !target.supabase_auth_id) {
          return bad("Only Google-linked accounts can be admins (admin sign-in is Google).");
        }
        const { error: e2 } = await db.from("ecobrew_users").update({ role }).eq("user_id", userId);
        return e2 ? bad("Could not update role.", 500) : NextResponse.json({ ok: true });
      }

      case "review:approve":
      case "review:delete": {
        const id = typeof body.id === "string" ? body.id : "";
        if (!UUID_RE.test(id)) return bad("Invalid review id.");
        const { error } = body.action === "review:delete"
          ? await db.from("ecobrew_reviews").delete().eq("id", id)
          : await db.from("ecobrew_reviews").update({ approved: body.approved === true }).eq("id", id);
        return error ? bad("Could not update review.", 500) : NextResponse.json({ ok: true });
      }

      case "contact:delete": {
        const id = typeof body.id === "string" ? body.id : "";
        if (!UUID_RE.test(id)) return bad("Invalid contact id.");
        const { error } = await db.from("ecobrew_contacts").delete().eq("id", id);
        return error ? bad("Could not delete message.", 500) : NextResponse.json({ ok: true });
      }

      case "content:save": {
        const values = body.values as Record<string, unknown> | null;
        if (!values || typeof values !== "object") return bad("No content supplied.");
        const rows: Array<{ key: ContentKey; value: string; updated_at: string }> = [];
        for (const [key, value] of Object.entries(values)) {
          if (!CONTENT_KEYS.includes(key as ContentKey)) return bad(`Unknown content key: ${key}`);
          if (typeof value !== "string" || value.length > 8000) return bad(`Invalid value for ${key}.`);
          const v = key === "about_body" || key === "help_note" ? value.trim() : value.trim().replace(/\s+/g, " ");
          if (!v && key !== "help_note") return bad(`${key} cannot be empty.`);
          if (key === "contact_email" && !isValidEmail(v)) return bad("Contact email is not a valid email.");
          if (key === "cod_enabled" && v !== "true" && v !== "false") return bad("COD toggle must be true or false.");
          if (key === "instagram_url") {
            let ok = false;
            try { const u = new URL(v); ok = u.protocol === "https:" && /(^|\.)instagram\.com$/.test(u.hostname); } catch { ok = false; }
            if (!ok) return bad("Instagram URL must be an https instagram.com link.");
          }
          rows.push({ key: key as ContentKey, value: v, updated_at: new Date().toISOString() });
        }
        if (!rows.length) return bad("Nothing to save.");
        const { error } = await db.from("site_content").upsert(rows, { onConflict: "key" });
        if (error) { console.error("content save error:", error.message); return bad("Could not save content.", 500); }
        return NextResponse.json({ ok: true });
      }

      default:
        return bad("Unknown action.");
    }
  } catch (e) {
    console.error("admin panel action error", e);
    return bad("Server error.", 500);
  }
}
