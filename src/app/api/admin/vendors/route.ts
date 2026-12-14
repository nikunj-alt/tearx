import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getAdminIdentity } from "@/lib/server/admin-role";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import {
  UUID_RE, isCollectionStatus, isVendorApprovalStatus, parseCollectionBulkInput,
  parseCollectionRouteInput, parseProductionBatchInput, parseVendorAccountNoteInput,
  parseVendorEntityControlInput, parseVendorPayoutInput,
} from "@/lib/validation";
import type { VendorSubmissions } from "@/lib/types";

/**
 * TeaRX Vendors for the admin panel: public-form submissions, vendor
 * portal accounts, admin-entered payout records, and vendor operations
 * (private admin notes/follow-ups, collection planning and routing,
 * production batches, audit log).
 *
 * The submission tables are public insert-only, portal rows are
 * own-row-only, and the operations tables have RLS with no policies at
 * all; phone numbers and private notes reach the browser only here,
 * after adminGuard has verified a signed-in database admin, via the
 * existing server-only Supabase client. Writes are validated actions
 * only — no deletes, and a payout is only ever a record of money
 * already paid, never a balance or a formula. Every successful write
 * adds an audit row whose summary carries no phone numbers, emails or
 * note bodies.
 */
const LIMIT = 500;
const AUDIT_LIMIT = 100;
const noStore = { headers: { "Cache-Control": "no-store" } };
const bad = (error: string, status = 400) =>
  NextResponse.json({ ok: false, error }, { status, ...noStore });

type Db = ReturnType<typeof getSupabaseServer>;

/** Rows of an admin-only side table for the ids already loaded, chunked so
 *  a full page of ids never makes an over-long PostgREST URL. */
async function fetchByIds(db: Db, table: string, columns: string, column: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return { data: [] as Array<Record<string, string | null>>, error: null };
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100));
  const results = await Promise.all(
    chunks.map((chunk) => db.from(table).select(columns).in(column, chunk)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { data: null, error: failed.error };
  // Side tables hold only text/date/uuid columns, all strings or null.
  return {
    data: results.flatMap((r) => r.data || []) as unknown as Array<Record<string, string | null>>,
    error: null,
  };
}

/** Record one successful admin write. Callers pass summaries built only
 *  from references, statuses, batch codes and counts. An audit failure is
 *  logged, never turned into a false failure of a completed write. */
async function audit(
  db: Db, adminUserId: string, action: string,
  entityType: string, entityId: string | null, summary: string,
) {
  try {
    const { error } = await db.from("tearx_vendor_audit_log").insert({
      admin_user_id: adminUserId.slice(0, 120), action: action.slice(0, 60),
      entity_type: entityType.slice(0, 40),
      entity_id: entityId ? entityId.slice(0, 120) : null,
      summary: summary.slice(0, 300),
    });
    if (error) console.error("vendor audit error:", error.message);
  } catch (e) {
    console.error("vendor audit error:", e);
  }
}

const BATCH_COLUMNS = "id, code, batch_date, status, note, created_at, updated_at";
const batchOut = (r: {
  id: string; code: string; batch_date: string; status: string;
  note: string | null; created_at: string; updated_at: string;
}) => ({
  id: r.id, code: r.code, batchDate: r.batch_date, status: r.status,
  note: r.note, createdAt: r.created_at, updatedAt: r.updated_at,
});

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const db = getSupabaseServer();
    const [signups, collections, retailers, accounts, payouts, batches, auditLog] = await Promise.all([
      db.from("tearx_vendor_signups")
        .select("id, reference, full_name, stall_name, phone, area, city, daily_quantity, collection_time, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_collection_requests")
        .select("id, reference, full_name, phone, area, ready_quantity, preferred_date, preferred_time, notes, status, vendor_account_id, planned_date, planned_time, actual_quantity, actual_unit, collected_date, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_retailer_enquiries")
        .select("id, reference, full_name, business_name, business_type, phone, email, area, interest, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_vendor_accounts")
        .select("id, email, full_name, stall_name, phone, area, city, daily_quantity, collection_time, approval_status, created_at, updated_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_vendor_payouts")
        .select("id, vendor_account_id, amount, payout_date, period, note, created_at", { count: "exact" })
        .order("payout_date", { ascending: false }).order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_production_batches")
        .select(BATCH_COLUMNS, { count: "exact" })
        .order("batch_date", { ascending: false }).order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_vendor_audit_log")
        .select("id, admin_user_id, action, entity_type, entity_id, summary, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(AUDIT_LIMIT),
    ]);
    const failed = [signups, collections, retailers, accounts, payouts, batches, auditLog]
      .find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json({ ok: false, error: failed.error.message }, { status: 500, ...noStore });
    }
    // Private admin meta/routing for exactly the rows loaded above.
    const [meta, routing] = await Promise.all([
      fetchByIds(db, "tearx_vendor_admin_meta",
        "entity_type, entity_id, admin_note, follow_up_date", "entity_id",
        [...(signups.data || []), ...(retailers.data || []), ...(accounts.data || [])].map((r) => r.id)),
      fetchByIds(db, "tearx_collection_routing",
        "collection_id, assignee, route_label, priority, admin_note, condition_note, batch_id",
        "collection_id", (collections.data || []).map((r) => r.id)),
    ]);
    const sideFailed = [meta, routing].find((r) => r.error);
    if (sideFailed?.error) {
      return NextResponse.json({ ok: false, error: sideFailed.error.message }, { status: 500, ...noStore });
    }
    const metaByKey = new Map((meta.data || []).map((r) => [`${r.entity_type}:${r.entity_id}`, r]));
    const routingById = new Map((routing.data || []).map((r) => [r.collection_id, r]));
    const metaOut = (type: string, id: string) => {
      const m = metaByKey.get(`${type}:${id}`);
      return { adminNote: m?.admin_note ?? null, followUpDate: m?.follow_up_date ?? null };
    };
    const vendors: VendorSubmissions = {
      signups: (signups.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, stallName: r.stall_name,
        phone: r.phone, area: r.area, city: r.city, dailyQuantity: r.daily_quantity,
        collectionTime: r.collection_time, status: r.status, createdAt: r.created_at,
        ...metaOut("signup", r.id),
      })),
      collections: (collections.data || []).map((r) => {
        const route = routingById.get(r.id);
        return {
          id: r.id, reference: r.reference, fullName: r.full_name, phone: r.phone,
          area: r.area, readyQuantity: r.ready_quantity, preferredDate: r.preferred_date,
          preferredTime: r.preferred_time, notes: r.notes, status: r.status, createdAt: r.created_at,
          vendorAccountId: r.vendor_account_id ?? null,
          plannedDate: r.planned_date ?? null, plannedTime: r.planned_time ?? null,
          actualQuantity: r.actual_quantity === null || r.actual_quantity === undefined
            ? null : Number(r.actual_quantity),
          actualUnit: r.actual_unit ?? null, collectedDate: r.collected_date ?? null,
          assignee: route?.assignee ?? null, routeLabel: route?.route_label ?? null,
          priority: route?.priority ?? "normal", adminNote: route?.admin_note ?? null,
          conditionNote: route?.condition_note ?? null, batchId: route?.batch_id ?? null,
        };
      }),
      retailers: (retailers.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, businessName: r.business_name,
        businessType: r.business_type, phone: r.phone, email: r.email, area: r.area,
        interest: r.interest, status: r.status, createdAt: r.created_at,
        ...metaOut("retailer", r.id),
      })),
      accounts: (accounts.data || []).map((r) => ({
        id: r.id, email: r.email, fullName: r.full_name, stallName: r.stall_name,
        phone: r.phone, area: r.area, city: r.city, dailyQuantity: r.daily_quantity,
        collectionTime: r.collection_time, approvalStatus: r.approval_status,
        createdAt: r.created_at, updatedAt: r.updated_at,
        ...metaOut("account", r.id),
      })),
      payouts: (payouts.data || []).map((r) => ({
        id: r.id, vendorAccountId: r.vendor_account_id, amount: Number(r.amount),
        payoutDate: r.payout_date, period: r.period, note: r.note, createdAt: r.created_at,
      })),
      batches: (batches.data || []).map(batchOut),
      audit: (auditLog.data || []).map((r) => ({
        id: r.id, adminUserId: r.admin_user_id, action: r.action,
        entityType: r.entity_type, entityId: r.entity_id ?? null,
        summary: r.summary, createdAt: r.created_at,
      })),
      counts: {
        signups: signups.count ?? signups.data?.length ?? 0,
        collections: collections.count ?? collections.data?.length ?? 0,
        retailers: retailers.count ?? retailers.data?.length ?? 0,
        accounts: accounts.count ?? accounts.data?.length ?? 0,
        payouts: payouts.count ?? payouts.data?.length ?? 0,
        batches: batches.count ?? batches.data?.length ?? 0,
        audit: auditLog.count ?? auditLog.data?.length ?? 0,
      },
    };
    return NextResponse.json({ ok: true, vendors }, noStore);
  } catch {
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500, ...noStore });
  }
}

/**
 * Actions:
 *  { action: "account:approval", accountId, status: pending|approved|rejected }
 *  { action: "collection:status", collectionId, status: new|scheduled|collected|closed }
 *  { action: "payout:create", accountId, amount, payoutDate, period?, note? }
 *    — approved vendors only; records a payout already made.
 *  { action: "entity:control", kind: signup|retailer, id, status, adminNote, followUpDate }
 *  { action: "account:note", accountId, adminNote, followUpDate }
 *  { action: "collection:route", collectionId, status, plannedDate, plannedTime,
 *    assignee, routeLabel, priority, adminNote, conditionNote, actualQuantity,
 *    actualUnit, collectedDate, batchId } — full update; a batch needs collected.
 *  { action: "collection:bulk", ids, status?, plannedDate?, plannedTime?,
 *    assignee?, routeLabel?, priority? } — only the keys provided change.
 *  { action: "batch:create", code, batchDate, status, note }
 *  { action: "batch:update", batchId, code, batchDate, status, note }
 * Multi-table writes are sequential, not one database transaction; a
 * second-step failure says plainly which part already saved.
 */
export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const identity = await getAdminIdentity();
  if (!identity.adminUserId) return bad("Forbidden.", 403);
  const adminUserId = identity.adminUserId;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") {
    return bad("Invalid request.");
  }
  const db = getSupabaseServer();
  const uuid = (v: unknown) => (typeof v === "string" && UUID_RE.test(v) ? v : null);
  const now = () => new Date().toISOString();
  try {
    switch (body.action) {
      case "account:approval": {
        const accountId = uuid(body.accountId);
        if (!accountId) return bad("Invalid vendor account.");
        if (!isVendorApprovalStatus(body.status)) {
          return bad("Approval status must be pending, approved or rejected.");
        }
        const { data, error } = await db.from("tearx_vendor_accounts")
          .update({ approval_status: body.status, updated_at: now() })
          .eq("id", accountId).select("id, approval_status");
        if (error) { console.error("vendor approval error:", error.message); return bad("Could not update the vendor account.", 500); }
        if (!data?.length) return bad("Vendor account not found.", 404);
        await audit(db, adminUserId, "account:approval", "account", accountId,
          `Vendor account approval set to ${data[0].approval_status}.`);
        return NextResponse.json(
          { ok: true, account: { id: data[0].id, approvalStatus: data[0].approval_status } }, noStore);
      }
      case "collection:status": {
        const collectionId = uuid(body.collectionId);
        if (!collectionId) return bad("Invalid collection request.");
        if (!isCollectionStatus(body.status)) {
          return bad("Collection status must be new, scheduled, collected or closed.");
        }
        const { data, error } = await db.from("tearx_collection_requests")
          .update({ status: body.status })
          .eq("id", collectionId).select("id, reference, status");
        if (error) { console.error("collection status error:", error.message); return bad("Could not update the collection request.", 500); }
        if (!data?.length) return bad("Collection request not found.", 404);
        // A batch link is traceability for collected patti only.
        if (body.status !== "collected") {
          await db.from("tearx_collection_routing").update({ batch_id: null }).eq("collection_id", collectionId);
        }
        await audit(db, adminUserId, "collection:status", "collection", collectionId,
          `Collection ${data[0].reference} status set to ${data[0].status}.`);
        return NextResponse.json(
          { ok: true, collection: { id: data[0].id, status: data[0].status } }, noStore);
      }
      case "payout:create": {
        const accountId = uuid(body.accountId);
        if (!accountId) return bad("Invalid vendor account.");
        const parsed = parseVendorPayoutInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const { data: account, error: lookupError } = await db.from("tearx_vendor_accounts")
          .select("id, approval_status").eq("id", accountId).maybeSingle();
        if (lookupError) { console.error("payout account lookup error:", lookupError.message); return bad("Could not load the vendor account.", 500); }
        if (!account) return bad("Vendor account not found.", 404);
        if (account.approval_status !== "approved") {
          return bad("A payout can only be recorded for an approved vendor.", 409);
        }
        const { data, error } = await db.from("tearx_vendor_payouts").insert({
          id: randomUUID(), vendor_account_id: accountId,
          amount: parsed.value.amount, payout_date: parsed.value.payoutDate,
          period: parsed.value.period, note: parsed.value.note,
        }).select("id, vendor_account_id, amount, payout_date, period, note, created_at");
        if (error) { console.error("payout insert error:", error.message); return bad("Could not record the payout.", 500); }
        if (!data?.length) return bad("Could not record the payout.", 500);
        const r = data[0];
        await audit(db, adminUserId, "payout:create", "payout", r.id,
          "Payout recorded for an approved vendor account.");
        return NextResponse.json({ ok: true, payout: {
          id: r.id, vendorAccountId: r.vendor_account_id, amount: Number(r.amount),
          payoutDate: r.payout_date, period: r.period, note: r.note, createdAt: r.created_at,
        } }, noStore);
      }
      case "entity:control": {
        const parsed = parseVendorEntityControlInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const v = parsed.value;
        const table = v.kind === "signup" ? "tearx_vendor_signups" : "tearx_retailer_enquiries";
        const { data, error } = await db.from(table)
          .update({ status: v.status }).eq("id", v.id).select("id, reference, status");
        if (error) { console.error("entity control error:", error.message); return bad("Could not update the record.", 500); }
        if (!data?.length) return bad(v.kind === "signup" ? "Vendor signup not found." : "Retailer enquiry not found.", 404);
        const { error: metaError } = await db.from("tearx_vendor_admin_meta").upsert({
          entity_type: v.kind, entity_id: v.id, admin_note: v.adminNote,
          follow_up_date: v.followUpDate, updated_at: now(),
        }, { onConflict: "entity_type,entity_id" });
        if (metaError) { console.error("entity meta error:", metaError.message); return bad("Status saved, but the admin note could not be saved.", 500); }
        await audit(db, adminUserId, "entity:control", v.kind, v.id,
          `${v.kind === "signup" ? "Signup" : "Retailer"} ${data[0].reference} status set to ${data[0].status}.`);
        return NextResponse.json({ ok: true, entity: {
          kind: v.kind, id: data[0].id, status: data[0].status,
          adminNote: v.adminNote, followUpDate: v.followUpDate,
        } }, noStore);
      }
      case "account:note": {
        const parsed = parseVendorAccountNoteInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const v = parsed.value;
        const { data: account, error: lookupError } = await db.from("tearx_vendor_accounts")
          .select("id").eq("id", v.accountId).maybeSingle();
        if (lookupError) { console.error("account note lookup error:", lookupError.message); return bad("Could not load the vendor account.", 500); }
        if (!account) return bad("Vendor account not found.", 404);
        const { error } = await db.from("tearx_vendor_admin_meta").upsert({
          entity_type: "account", entity_id: v.accountId, admin_note: v.adminNote,
          follow_up_date: v.followUpDate, updated_at: now(),
        }, { onConflict: "entity_type,entity_id" });
        if (error) { console.error("account meta error:", error.message); return bad("Could not save the admin note.", 500); }
        await audit(db, adminUserId, "account:note", "account", v.accountId,
          "Vendor account admin note or follow-up updated.");
        return NextResponse.json({ ok: true, account: {
          id: v.accountId, adminNote: v.adminNote, followUpDate: v.followUpDate,
        } }, noStore);
      }
      case "collection:route": {
        const parsed = parseCollectionRouteInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const v = parsed.value;
        if (v.batchId) {
          const { data: batch, error: batchError } = await db.from("tearx_production_batches")
            .select("id").eq("id", v.batchId).maybeSingle();
          if (batchError) { console.error("route batch lookup error:", batchError.message); return bad("Could not load the production batch.", 500); }
          if (!batch) return bad("Production batch not found.", 404);
        }
        const { data, error } = await db.from("tearx_collection_requests").update({
          status: v.status, planned_date: v.plannedDate, planned_time: v.plannedTime,
          actual_quantity: v.actualQuantity, actual_unit: v.actualUnit,
          collected_date: v.collectedDate,
        }).eq("id", v.collectionId).select("id, reference, status");
        if (error) { console.error("collection route error:", error.message); return bad("Could not update the collection request.", 500); }
        if (!data?.length) return bad("Collection request not found.", 404);
        const { error: routingError } = await db.from("tearx_collection_routing").upsert({
          collection_id: v.collectionId, assignee: v.assignee, route_label: v.routeLabel,
          priority: v.priority, admin_note: v.adminNote, condition_note: v.conditionNote,
          batch_id: v.batchId, updated_at: now(),
        }, { onConflict: "collection_id" });
        if (routingError) { console.error("collection routing error:", routingError.message); return bad("Collection saved, but its routing could not be saved.", 500); }
        await audit(db, adminUserId, "collection:route", "collection", v.collectionId,
          `Collection ${data[0].reference} routed; status ${data[0].status}, priority ${v.priority}.`);
        return NextResponse.json(
          { ok: true, collection: { id: data[0].id, status: data[0].status } }, noStore);
      }
      case "collection:bulk": {
        const parsed = parseCollectionBulkInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const { ids, fields } = parsed.value;
        const { data: found, error: lookupError } = await db
          .from("tearx_collection_requests").select("id").in("id", ids);
        if (lookupError) { console.error("bulk lookup error:", lookupError.message); return bad("Could not load the collection requests.", 500); }
        if ((found || []).length !== ids.length) {
          return bad("One or more collection requests were not found.", 404);
        }
        const collectionFields: Record<string, unknown> = {};
        if ("status" in fields) collectionFields.status = fields.status;
        if ("plannedDate" in fields) collectionFields.planned_date = fields.plannedDate;
        if ("plannedTime" in fields) collectionFields.planned_time = fields.plannedTime;
        const routingNeeded = "assignee" in fields || "routeLabel" in fields || "priority" in fields;
        // Load existing routing before any write, so a lookup failure
        // cannot leave a half-applied bulk update behind.
        let existing: Array<Record<string, unknown>> = [];
        if (routingNeeded) {
          const { data, error: routingLookupError } = await db
            .from("tearx_collection_routing")
            .select("collection_id, assignee, route_label, priority, admin_note, condition_note, batch_id")
            .in("collection_id", ids);
          if (routingLookupError) { console.error("bulk routing lookup error:", routingLookupError.message); return bad("Could not load collection routing.", 500); }
          existing = data || [];
        }
        if (Object.keys(collectionFields).length) {
          const { error } = await db.from("tearx_collection_requests")
            .update(collectionFields).in("id", ids).select("id");
          if (error) { console.error("bulk collection error:", error.message); return bad("Could not update the collection requests.", 500); }
        }
        if (routingNeeded) {
          // Merge over each existing routing row so notes, condition, batch
          // and unprovided routing fields are preserved exactly.
          const byId = new Map(existing.map((r) => [String(r.collection_id).toLowerCase(), r]));
          const stamp = now();
          const rows = ids.map((id) => {
            const old = byId.get(id.toLowerCase());
            return {
              collection_id: id,
              assignee: "assignee" in fields ? fields.assignee : old?.assignee ?? null,
              route_label: "routeLabel" in fields ? fields.routeLabel : old?.route_label ?? null,
              priority: "priority" in fields ? fields.priority : old?.priority ?? "normal",
              admin_note: old?.admin_note ?? null,
              condition_note: old?.condition_note ?? null,
              batch_id: fields.status && fields.status !== "collected" ? null : old?.batch_id ?? null,
              updated_at: stamp,
            };
          });
          const { error } = await db.from("tearx_collection_routing")
            .upsert(rows, { onConflict: "collection_id" });
          if (error) {
            console.error("bulk routing error:", error.message);
            return bad(Object.keys(collectionFields).length
              ? "Collections saved, but their routing could not be saved."
              : "Could not save collection routing.", 500);
          }
        }
        if (!routingNeeded && fields.status && fields.status !== "collected") {
          await db.from("tearx_collection_routing").update({ batch_id: null }).in("collection_id", ids);
        }
        await audit(db, adminUserId, "collection:bulk", "collection", null,
          `Bulk updated ${ids.length} collection request${ids.length === 1 ? "" : "s"}${fields.status ? `; status ${fields.status}` : ""}.`);
        return NextResponse.json({ ok: true, updated: ids.length }, noStore);
      }
      case "batch:create":
      case "batch:update": {
        const creating = body.action === "batch:create";
        const batchId = creating ? null : uuid(body.batchId);
        if (!creating && !batchId) return bad("Invalid production batch.");
        const parsed = parseProductionBatchInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const v = parsed.value;
        const fields = {
          code: v.code, batch_date: v.batchDate, status: v.status,
          note: v.note, updated_at: now(),
        };
        const { data, error } = creating
          ? await db.from("tearx_production_batches")
              .insert({ id: randomUUID(), ...fields }).select(BATCH_COLUMNS)
          : await db.from("tearx_production_batches")
              .update(fields).eq("id", batchId).select(BATCH_COLUMNS);
        if (error) {
          if (error.code === "23505") return bad("A production batch with this code already exists.", 409);
          console.error("batch write error:", error.message);
          return bad("Could not save the production batch.", 500);
        }
        if (!data?.length) return bad(creating ? "Could not save the production batch." : "Production batch not found.", creating ? 500 : 404);
        await audit(db, adminUserId, body.action, "batch", data[0].id,
          `Production batch ${data[0].code} ${creating ? "created" : "updated"}; status ${data[0].status}.`);
        return NextResponse.json({ ok: true, batch: batchOut(data[0]) }, noStore);
      }
      default:
        return bad("Unknown action.");
    }
  } catch (e) {
    console.error("admin vendors write error", e);
    return bad("Server error.", 500);
  }
}
