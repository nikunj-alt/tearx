import { NextResponse } from "next/server";
import { getAdminIdentity } from "@/lib/server/admin-role";
import { adminGuard } from "@/lib/server/guards";
import { getSiteContent } from "@/lib/server/site-content";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import {
  CONTENT_KEYS,
  contentFieldLabel,
  normalizeContentValue,
  type ContentKey,
} from "@/lib/site-content";
import { UUID_RE, isValidEmail } from "@/lib/validation";
import { normalizeRuleContentValue } from "@/lib/store-rules";

/**
 * Admin panel data + actions that the older routes don't cover: users
 * (never password hashes), review moderation, editable site content /
 * store settings. Orders, products and contacts reuse their existing
 * guarded routes. Every handler starts with adminGuard() (database role).
 */

const USER_FIELDS =
  "user_id,name,email,phone,city,state,pincode,role,supabase_auth_id,created_at";

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const db = getSupabaseServer();
    const identity = await getAdminIdentity();
    const [users, reviews, content] = await Promise.all([
      db.from("ecobrew_users").select(USER_FIELDS).order("created_at", { ascending: false }),
      db.from("ecobrew_reviews")
        .select("id,user_id,product_slug,rating,body,approved,created_at")
        .order("created_at", { ascending: false }),
      getSiteContent(),
    ]);
    // Partial success: one failing table must not blank the rest of the
    // panel (site content especially). Failures are logged and surfaced to
    // the UI as warnings[] alongside whatever did load.
    const warnings: string[] = [];
    if (users.error) {
      console.error("admin panel users error:", users.error.message);
      warnings.push("Could not load users.");
    }
    if (reviews.error) {
      console.error("admin panel reviews error:", reviews.error.message);
      warnings.push("Could not load reviews.");
    }
    const rows = (users.error ? [] : (users.data ?? [])) as Array<Record<string, unknown>>;
    const nameOf = new Map(rows.map((u) => [String(u.user_id), String(u.name || u.email || u.user_id)]));
    return NextResponse.json({
      ok: true,
      me: identity.adminUserId,
      users: rows.map((u) => ({
        userId: u.user_id, name: u.name || "", email: u.email || "",
        phone: u.phone || "", city: u.city || "", state: u.state || "",
        pincode: u.pincode || "", role: u.role === "admin" ? "admin" : "customer",
        googleLinked: Boolean(u.supabase_auth_id), createdAt: u.created_at,
      })),
      // Reviews table errors degrade to an empty list + a warning above.
      reviews: (reviews.error ? [] : (reviews.data ?? [])).map((r: Record<string, unknown>) => ({
        id: r.id, userId: r.user_id, name: nameOf.get(String(r.user_id)) ?? "TeaRX customer",
        productSlug: r.product_slug, rating: r.rating, body: r.body,
        approved: Boolean(r.approved), createdAt: r.created_at,
      })),
      content,
      warnings,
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
        // Targeted lookups only (the user, then an admin head-count when
        // demoting) — never the whole users table.
        const { data: target, error } = await db.from("ecobrew_users")
          .select("user_id,role,supabase_auth_id")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) { console.error("admin user lookup error:", error.message); return bad("Could not load user.", 500); }
        if (!target) return bad("User not found.", 404);
        const identity = await getAdminIdentity();
        if (role === "customer") {
          // Both proven identities count, so holding a Google and a local
          // session at once cannot be used to demote yourself either way.
          if (identity.userIds.includes(String(target.user_id))) {
            return bad("You cannot demote yourself.");
          }
          if (target.role === "admin") {
            const { count, error: countError } = await db.from("ecobrew_users")
              .select("*", { count: "exact", head: true })
              .eq("role", "admin");
            if (countError) { console.error("admin count error:", countError.message); return bad("Could not check admins.", 500); }
            if ((count ?? 0) <= 1) return bad("Cannot demote the last admin.");
          }
        }
        // Any account can be an admin — Google or local username/password.
        // Only an existing admin reaches this handler (adminGuard above),
        // and nobody is promoted automatically.
        const { data: updated, error: e2 } = await db.from("ecobrew_users")
          .update({ role }).eq("user_id", userId).select("user_id");
        if (e2) return bad("Could not update role.", 500);
        if (!updated?.length) return bad("User not found.", 404);
        return NextResponse.json({ ok: true });
      }

      case "review:approve":
      case "review:delete": {
        const id = typeof body.id === "string" ? body.id : "";
        if (!UUID_RE.test(id)) return bad("Invalid review id.");
        const { data, error } = body.action === "review:delete"
          ? await db.from("ecobrew_reviews").delete().eq("id", id).select("id")
          : await db.from("ecobrew_reviews").update({ approved: body.approved === true }).eq("id", id).select("id");
        if (error) return bad("Could not update review.", 500);
        if (!data?.length) return bad("Review not found.", 404);
        return NextResponse.json({ ok: true });
      }

      case "contact:delete": {
        const id = typeof body.id === "string" ? body.id : "";
        if (!UUID_RE.test(id)) return bad("Invalid contact id.");
        const { data, error } = await db.from("ecobrew_contacts").delete().eq("id", id).select("id");
        if (error) return bad("Could not delete message.", 500);
        if (!data?.length) return bad("Message not found.", 404);
        return NextResponse.json({ ok: true });
      }

      case "content:save": {
        const values = body.values as Record<string, unknown> | null;
        if (!values || typeof values !== "object") return bad("No content supplied.");
        const rows: Array<{ key: ContentKey; value: string; updated_at: string }> = [];
        for (const [key, value] of Object.entries(values)) {
          if (!CONTENT_KEYS.includes(key as ContentKey)) return bad(`Unknown content field: ${key}.`);
          if (typeof value !== "string" || value.length > 8000) return bad(`${contentFieldLabel(key)} is invalid or too long (max 8000 characters).`);
          let v = normalizeContentValue(key as ContentKey, value);
          if (!v && key !== "help_note") return bad(`${contentFieldLabel(key)} cannot be empty.`);
          if (key === "contact_email" && !isValidEmail(v)) return bad("Contact email is not a valid email.");
          // Store rules (payment toggles, shipping, low stock): bounded
          // whole numbers / exact booleans, stored canonicalized. Both
          // payment methods off is allowed on purpose — checkout shows a
          // clear unavailable state and the server rejects new orders, so
          // it works as a deliberate store-closed switch.
          const rule = normalizeRuleContentValue(key, v);
          if (rule && "error" in rule) return bad(rule.error);
          if (rule) v = rule.value;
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
