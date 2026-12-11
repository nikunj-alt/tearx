import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { resolveProductImage } from "@/lib/services/products";
import type { OrderStatus } from "@/lib/types";
import { sanitizeStockCount } from "@/lib/store-rules";
import {
  ORDER_STATUSES,
  UUID_RE,
  parseDeliveryDate,
  sanitizeOrderStatus,
  statusAfterDeliveryDate,
  validateProductInput,
} from "@/lib/validation";

/**
 * POST /api/admin
 * Server-guarded admin mutations, consolidated into one action router in the
 * style of StuVity. Every action is verified server-side via adminGuard()
 * (database role) before touching data — never trust the client.
 *
 * Actions:
 *  - product:upsert        { product, create? } (create:true -> 409 if slug exists)
 *  - product:toggle-stock  { slug, inStock }
 *  - product:delete        { slug }
 *  - order:status          { id, status }
 *  - order:delivery-date   { id, date }
 *  - contact:reply         { id, reply }
 */

function dbError(error: { message: string }) {
  console.error("admin action db error:", error.message);
  return NextResponse.json({ ok: false, error: "Database error." }, { status: 500 });
}

function notFound(what: string) {
  return NextResponse.json({ ok: false, error: `${what} not found.` }, { status: 404 });
}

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
        const result = validateProductInput(
          (body.product ?? {}) as Record<string, unknown>,
        );
        if ("error" in result) {
          return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
        }
        const p = result.product;
        if (body.create === true) {
          // A "new product" save must not silently overwrite an existing
          // product that happens to share the slug (upsert would).
          const { data: existing, error: lookupError } = await db
            .from("ecobrew_products")
            .select("slug")
            .eq("slug", p.slug)
            .maybeSingle();
          if (lookupError) return dbError(lookupError);
          if (existing) {
            return NextResponse.json(
              {
                ok: false,
                error: `A product with the slug "${p.slug}" already exists. Edit that product instead, or choose a different slug.`,
              },
              { status: 409 },
            );
          }
        }
        const { error } = await db.from("ecobrew_products").upsert([
          {
            slug: p.slug,
            name: p.name,
            category: p.category,
            price: p.price,
            short_description: p.shortDescription,
            description: p.description,
            image: resolveProductImage(p.image, p.slug),
            impact: p.impact,
            in_stock: p.inStock,
            ...(p.stockCount !== undefined ? { stock_count: p.stockCount } : {}),
            featured: p.featured,
            related: p.related,
          },
        ]);
        if (error) {
          console.error("admin product upsert error:", error.message);
          return NextResponse.json({ ok: false, error: "Could not save product." }, { status: 500 });
        }
        return NextResponse.json({ ok: true });
      }

      case "product:toggle-stock": {
        const slug = String(body.slug ?? "");
        const inStock = !!body.inStock;
        // Fetch first so a tracked count is respected: marking out pauses
        // the product without destroying its count, and a tracked 0 cannot
        // be toggled back in until units are actually recorded.
        const { data: existing, error: lookupError } = await db
          .from("ecobrew_products")
          .select("*")
          .eq("slug", slug)
          .maybeSingle();
        if (lookupError) return dbError(lookupError);
        if (!existing) return notFound("Product");
        const stockCount = sanitizeStockCount(existing.stock_count);
        if (inStock && stockCount === 0) {
          return NextResponse.json(
            { ok: false, error: "Stock count is 0 — set a stock count above 0 (or clear it for untracked) before marking this in stock." },
            { status: 400 },
          );
        }
        const { data, error } = await db
          .from("ecobrew_products")
          .update({ in_stock: inStock })
          .eq("slug", slug)
          .select("slug");
        if (error) return dbError(error);
        if (!data?.length) return notFound("Product");
        return NextResponse.json({ ok: true });
      }

      case "product:delete": {
        const { data, error } = await db
          .from("ecobrew_products")
          .delete()
          .eq("slug", String(body.slug ?? ""))
          .select("slug");
        if (error) return dbError(error);
        if (!data?.length) return notFound("Product");
        return NextResponse.json({ ok: true });
      }

      case "order:status": {
        const status = body.status as OrderStatus;
        if (!ORDER_STATUSES.includes(status)) {
          return NextResponse.json({ ok: false, error: "Invalid status." }, { status: 400 });
        }
        const { data, error } = await db
          .from("ecobrew_orders")
          .update({ status })
          .eq("id", String(body.id ?? ""))
          .select("id");
        if (error) return dbError(error);
        if (!data?.length) return notFound("Order");
        return NextResponse.json({ ok: true });
      }

      case "order:delivery-date": {
        const id = String(body.id ?? "");
        const parsed = parseDeliveryDate(body.date);
        if ("error" in parsed) {
          return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
        }
        // Fetch first: a missing order is a 404, and the current status
        // decides whether setting a date may advance the order at all
        // (never reopen delivered/cancelled; clearing changes no status).
        const { data: existing, error: lookupError } = await db
          .from("ecobrew_orders")
          .select("id,status")
          .eq("id", id)
          .maybeSingle();
        if (lookupError) return dbError(lookupError);
        if (!existing) return notFound("Order");
        const current = sanitizeOrderStatus(existing.status);
        const next = statusAfterDeliveryDate(current, parsed.date);
        const patch: Record<string, unknown> = { delivery_date: parsed.date };
        if (next !== current) patch.status = next;
        const { data, error } = await db
          .from("ecobrew_orders")
          .update(patch)
          .eq("id", id)
          .select("id");
        if (error) return dbError(error);
        if (!data?.length) return notFound("Order");
        return NextResponse.json({ ok: true });
      }

      case "contact:reply": {
        const id = typeof body.id === "string" ? body.id : "";
        if (!UUID_RE.test(id)) {
          return NextResponse.json({ ok: false, error: "Invalid contact id." }, { status: 400 });
        }
        const reply = typeof body.reply === "string" ? body.reply.trim().slice(0, 4000) : "";
        if (!reply) {
          return NextResponse.json({ ok: false, error: "Reply is empty." }, { status: 400 });
        }
        const { data, error } = await db
          .from("ecobrew_contacts")
          .update({ reply, replied_at: new Date().toISOString() })
          .eq("id", id)
          .select("id");
        if (error) return dbError(error);
        if (!data?.length) return notFound("Message");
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
