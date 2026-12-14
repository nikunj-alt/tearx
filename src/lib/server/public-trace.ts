import "server-only";
import { collectionGrams } from "@/lib/coins";
import { publicBatchPatti, publicVendorCard } from "@/lib/next-pack";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { UUID_RE } from "@/lib/validation";

/**
 * The two public QR pages, server-side. The service client is used because
 * the tables are private, so the queries here are the privacy boundary:
 * they select only the safe columns, only for an exact random token, and a
 * revoked card / disabled batch / unknown token all read as nothing.
 */

export async function loadPublicVendor(token: string) {
  if (!UUID_RE.test(token) || !isSupabaseServerConfigured()) return null;
  try {
    const db = getSupabaseServer();
    const { data: card } = await db.from("tearx_vendor_qr_cards")
      .select("vendor_account_id, revoked_at").eq("token", token).maybeSingle();
    if (!card || card.revoked_at) return null;
    const { data: vendor } = await db.from("tearx_vendor_accounts")
      .select("stall_name, city, approval_status")
      .eq("id", card.vendor_account_id).maybeSingle();
    if (!vendor) return null;
    const { data: collections } = await db.from("tearx_collection_requests")
      .select("actual_quantity, actual_unit")
      .eq("vendor_account_id", card.vendor_account_id).eq("status", "collected");
    const rows = collections || [];
    return publicVendorCard({
      stallName: vendor.stall_name, city: vendor.city,
      approvalStatus: vendor.approval_status, revoked: false,
      grams: rows.reduce(
        (s, c) => s + (collectionGrams(
          c.actual_quantity === null ? null : Number(c.actual_quantity),
          c.actual_unit) ?? 0), 0),
      collectedCount: rows.length,
    });
  } catch {
    return null;
  }
}

export async function loadPublicBatch(token: string) {
  if (!UUID_RE.test(token) || !isSupabaseServerConfigured()) return null;
  try {
    const db = getSupabaseServer();
    const { data: batch } = await db.from("tearx_production_batches")
      .select("id, code, batch_date, status, public_enabled")
      .eq("public_token", token).maybeSingle();
    if (!batch || batch.public_enabled !== true) return null;
    const [{ data: routing }, { data: outputs }] = await Promise.all([
      db.from("tearx_collection_routing").select("collection_id").eq("batch_id", batch.id),
      db.from("tearx_batch_outputs")
        .select("product_slug, ready_qty").eq("batch_id", batch.id),
    ]);
    const ids = (routing || []).map((r) => r.collection_id);
    const { data: collections } = ids.length
      ? await db.from("tearx_collection_requests")
          .select("area, status, actual_quantity, actual_unit").in("id", ids)
      : { data: [] };
    const slugs = (outputs || []).filter((o) => Number(o.ready_qty) > 0)
      .map((o) => o.product_slug);
    const { data: products } = slugs.length
      ? await db.from("ecobrew_products").select("slug, name").in("slug", slugs)
      : { data: [] };
    const nameOf = new Map((products || []).map((p) => [p.slug, p.name]));
    return {
      code: batch.code as string,
      batchDate: batch.batch_date as string,
      status: batch.status as string,
      /** Products an admin entered as ready in this batch — entered, not inferred. */
      products: (outputs || []).filter((o) => Number(o.ready_qty) > 0).map((o) => ({
        name: nameOf.get(o.product_slug) ?? o.product_slug,
        readyQty: Number(o.ready_qty),
      })),
      patti: publicBatchPatti((collections || []).map((c) => ({
        area: c.area, status: c.status,
        actualQuantity: c.actual_quantity === null ? null : Number(c.actual_quantity),
        actualUnit: c.actual_unit,
      }))),
    };
  } catch {
    return null;
  }
}
