import "server-only";
import { collectionGrams } from "@/lib/coins";
import type { getSupabaseServer } from "@/lib/services/supabase-server";
import type { TeaRXNextPackData } from "@/lib/types";

/**
 * Admin-only loader for the next pack. Called only from the vendors admin
 * route, after adminGuard. Fail-soft like coins: if the migration cannot be
 * read yet the rest of Vendors keeps working and the new views say so.
 * Signed photo URLs are deliberately NOT minted here — the photos route
 * makes short-lived ones on demand, for one collection at a time.
 */
type Db = ReturnType<typeof getSupabaseServer>;
type Row = Record<string, string | number | boolean | null>;
const LIMIT = 500;
const str = (v: Row[string]) => (v === null || v === undefined ? null : String(v));
const num = (v: Row[string]) => (v === null || v === undefined ? null : Number(v));

export const emptyNextPack = (available: boolean): TeaRXNextPackData => ({
  available, products: [], photos: [], qrCards: [], batchPublic: [],
  batchOutputs: [], stockMovements: [], shopOrders: [], vendorGrams: [],
  emailAlerts: [],
});

async function rows(query: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as Row[];
}

export async function loadNextPack(db: Db): Promise<TeaRXNextPackData> {
  try {
    const [products, photos, qrCards, batchPublic, outputs, movements, orders, alerts] =
      await Promise.all([
        rows(db.from("ecobrew_products")
          .select("slug, name, price, stock_count, in_stock").order("slug")),
        rows(db.from("tearx_collection_photos")
          .select("id, collection_id, content_type, size_bytes, caption, uploaded_by, created_at")
          .order("created_at", { ascending: false }).limit(LIMIT)),
        rows(db.from("tearx_vendor_qr_cards")
          .select("vendor_account_id, token, issued_at, revoked_at").limit(LIMIT)),
        rows(db.from("tearx_production_batches")
          .select("id, public_token, public_enabled").limit(LIMIT)),
        rows(db.from("tearx_batch_outputs")
          .select("batch_id, product_slug, planned_qty, ready_qty, damaged_qty, applied_qty, note, updated_at")
          .order("product_slug").limit(2000)),
        rows(db.from("tearx_stock_movements")
          .select("id, product_slug, delta, reason, batch_id, shop_order_id, stock_before, stock_after, created_by, created_at")
          .order("created_at", { ascending: false }).limit(200)),
        rows(db.from("tearx_shop_orders")
          .select("id, reference, full_name, business_name, business_type, phone, email, area, notes, status, total_inr, stock_decremented_at, stock_restored_at, created_at, updated_at")
          .order("created_at", { ascending: false }).limit(LIMIT)),
        rows(db.from("tearx_email_alerts")
          .select("id, vendor_account_id, kind, status, attempts, created_at, sent_at")
          .order("created_at", { ascending: false }).limit(100)),
      ]);
    const orderIds = orders.map((o) => String(o.id));
    const [items, meta] = orderIds.length ? await Promise.all([
      rows(db.from("tearx_shop_order_items")
        .select("shop_order_id, product_slug, product_name_snapshot, unit_price_inr, quantity")
        .in("shop_order_id", orderIds.slice(0, 100))),
      rows(db.from("tearx_vendor_admin_meta")
        .select("entity_id, admin_note, follow_up_date")
        .eq("entity_type", "shop_order").in("entity_id", orderIds.slice(0, 100))),
    ]) : [[], []];
    // Orders beyond the first URL-safe chunk still get their lines.
    for (let i = 100; i < orderIds.length; i += 100) {
      items.push(...await rows(db.from("tearx_shop_order_items")
        .select("shop_order_id, product_slug, product_name_snapshot, unit_price_inr, quantity")
        .in("shop_order_id", orderIds.slice(i, i + 100))));
      meta.push(...await rows(db.from("tearx_vendor_admin_meta")
        .select("entity_id, admin_note, follow_up_date")
        .eq("entity_type", "shop_order").in("entity_id", orderIds.slice(i, i + 100))));
    }
    // Badge weight must never come from a truncated page: page through every
    // collected linked collection, kg/g only, like the coins weights.
    const grams = new Map<string, { grams: number; collectedCount: number }>();
    for (let from = 0; ; from += LIMIT) {
      const page = await rows(db.from("tearx_collection_requests")
        .select("vendor_account_id, actual_quantity, actual_unit")
        .eq("status", "collected").order("id").range(from, from + LIMIT - 1));
      for (const c of page) {
        const id = str(c.vendor_account_id);
        if (!id) continue;
        const entry = grams.get(id) ?? { grams: 0, collectedCount: 0 };
        entry.grams += collectionGrams(num(c.actual_quantity), str(c.actual_unit)) ?? 0;
        entry.collectedCount += 1;
        grams.set(id, entry);
      }
      if (page.length < LIMIT) break;
    }
    const metaById = new Map(meta.map((m) => [String(m.entity_id), m]));
    return {
      available: true,
      products: products.map((p) => ({
        slug: String(p.slug), name: String(p.name), price: Number(p.price),
        stockCount: num(p.stock_count), inStock: p.in_stock === true,
      })),
      photos: photos.map((p) => ({
        id: String(p.id), collectionId: String(p.collection_id),
        contentType: String(p.content_type), sizeBytes: Number(p.size_bytes),
        caption: str(p.caption), uploadedBy: String(p.uploaded_by),
        createdAt: String(p.created_at),
      })),
      qrCards: qrCards.map((c) => ({
        vendorAccountId: String(c.vendor_account_id), token: String(c.token),
        issuedAt: String(c.issued_at), revokedAt: str(c.revoked_at),
      })),
      batchPublic: batchPublic.filter((b) => b.public_token).map((b) => ({
        batchId: String(b.id), publicToken: String(b.public_token),
        publicEnabled: b.public_enabled === true,
      })),
      batchOutputs: outputs.map((o) => ({
        batchId: String(o.batch_id), productSlug: String(o.product_slug),
        plannedQty: Number(o.planned_qty), readyQty: Number(o.ready_qty),
        damagedQty: Number(o.damaged_qty), appliedQty: Number(o.applied_qty),
        note: str(o.note), updatedAt: String(o.updated_at),
      })),
      stockMovements: movements.map((m) => ({
        id: String(m.id), productSlug: String(m.product_slug),
        delta: Number(m.delta), reason: String(m.reason),
        batchId: str(m.batch_id), shopOrderId: str(m.shop_order_id),
        stockBefore: Number(m.stock_before), stockAfter: Number(m.stock_after),
        createdBy: String(m.created_by), createdAt: String(m.created_at),
      })),
      shopOrders: orders.map((o) => ({
        id: String(o.id), reference: String(o.reference),
        fullName: String(o.full_name), businessName: String(o.business_name),
        businessType: String(o.business_type), phone: String(o.phone),
        email: str(o.email), area: String(o.area), notes: str(o.notes),
        status: String(o.status), totalInr: Number(o.total_inr),
        stockDecrementedAt: str(o.stock_decremented_at),
        stockRestoredAt: str(o.stock_restored_at),
        createdAt: String(o.created_at), updatedAt: String(o.updated_at),
        items: items.filter((i) => String(i.shop_order_id) === String(o.id)).map((i) => ({
          productSlug: String(i.product_slug),
          productName: String(i.product_name_snapshot),
          unitPriceInr: Number(i.unit_price_inr), quantity: Number(i.quantity),
        })),
        adminNote: str(metaById.get(String(o.id))?.admin_note ?? null),
        followUpDate: str(metaById.get(String(o.id))?.follow_up_date ?? null),
      })),
      vendorGrams: [...grams.entries()].map(([vendorAccountId, v]) => ({
        vendorAccountId, ...v,
      })),
      emailAlerts: alerts.map((a) => ({
        id: String(a.id), vendorAccountId: String(a.vendor_account_id),
        kind: String(a.kind), status: String(a.status),
        attempts: Number(a.attempts), createdAt: String(a.created_at),
        sentAt: str(a.sent_at),
      })),
    };
  } catch (e) {
    console.error("next pack load error:", e instanceof Error ? e.message : e);
    return emptyNextPack(false);
  }
}
