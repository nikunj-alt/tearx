import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { resolveProductImage } from "@/lib/services/products";
import type { OrderStatus, Product } from "@/lib/types";

/**
 * POST /api/admin
 * Server-guarded admin mutations, consolidated into one action router in the
 * style of StuVity. Every action is verified server-side via adminGuard()
 * (database role) before touching data — never trust the client.
 *
 * Actions:
 *  - product:upsert        { product }
 *  - product:toggle-stock  { slug, inStock }
 *  - product:delete        { slug }
 *  - order:status          { id, status }
 *  - order:delivery-date   { id, date }
 *  - contact:reply         { id, reply }
 */

const VALID_STATUSES: OrderStatus[] = [
  "pending",
  "approved",
  "in_transit",
  "delivered",
  "cancelled",
];

export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const db = getSupabaseServer();

  try {
    switch (body.action) {
      case "product:upsert": {
        const p = (body.product ?? {}) as Partial<Product> & { slug?: string };
        const slug = p.slug?.trim().toLowerCase().replace(/\s+/g, "-");
        if (!slug || !p.name?.trim()) {
          return NextResponse.json(
            { ok: false, error: "Slug and name are required." },
            { status: 400 },
          );
        }
        const { error } = await db.from("ecobrew_products").upsert([
          {
            slug,
            name: (p.name ?? "").trim(),
            category: p.category ?? "decor",
            price: Number(p.price ?? 0),
            short_description: p.shortDescription ?? "",
            description: p.description ?? "",
            image: resolveProductImage(p.image, slug),
            impact: p.impact ?? "",
            in_stock: p.inStock ?? true,
            featured: p.featured ?? false,
            related: p.related ?? [],
          },
        ]);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      case "product:toggle-stock": {
        const { error } = await db
          .from("ecobrew_products")
          .update({ in_stock: !!body.inStock })
          .eq("slug", String(body.slug ?? ""));
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      case "product:delete": {
        const { error } = await db
          .from("ecobrew_products")
          .delete()
          .eq("slug", String(body.slug ?? ""));
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      case "order:status": {
        const status = body.status as OrderStatus;
        if (!VALID_STATUSES.includes(status)) {
          return NextResponse.json({ ok: false, error: "Invalid status." }, { status: 400 });
        }
        const { error } = await db
          .from("ecobrew_orders")
          .update({ status })
          .eq("id", String(body.id ?? ""));
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      case "order:delivery-date": {
        const id = String(body.id ?? "");
        const value = body.date;
        const date =
          typeof value === "string" && value ? new Date(value).toISOString() : null;
        if (date === null && value !== null && value !== undefined) {
          return NextResponse.json({ ok: false, error: "Invalid date." }, { status: 400 });
        }
        const { error } = await db
          .from("ecobrew_orders")
          .update({ delivery_date: date, status: date ? "in_transit" : "approved" })
          .eq("id", id);
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      case "contact:reply": {
        const reply = typeof body.reply === "string" ? body.reply.trim() : "";
        if (!reply) {
          return NextResponse.json({ ok: false, error: "Reply is empty." }, { status: 400 });
        }
        const { error } = await db
          .from("ecobrew_contacts")
          .update({ reply, replied_at: new Date().toISOString() })
          .eq("id", String(body.id ?? ""));
        if (error) {
          return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ ok: false, error: "Unknown action." }, { status: 400 });
    }
  } catch (e) {
    console.error("admin action error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
