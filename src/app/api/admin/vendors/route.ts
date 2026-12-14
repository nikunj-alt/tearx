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
import { eligibleCoinWeights, MAX_MANUAL_ADJUSTMENT_COINS } from "@/lib/coins";
import {
  approvedAlert, coinsCreditedAlert, pickupPlannedAlert, redemptionAlert,
  SHOP_ORDER_STATUSES,
} from "@/lib/next-pack";
import { loadNextPack } from "@/lib/server/next-pack-admin";
import { sendVendorAlert, sendVendorAlerts } from "@/lib/server/vendor-alerts";
import type { TeaRXCoinsData, VendorSubmissions } from "@/lib/types";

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
 * already paid. TeaRX Coins ride along here too: pending delivered-order
 * pools (reference and total only, never the customer), the full ledger
 * and redemption queue, with every write delegated to the SQL RPCs that
 * own the maths and the audit row. Every successful write adds an audit
 * row whose summary carries no phone numbers, emails or note bodies.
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

/* ---------------- TeaRX Coins ----------------
 * Balances must never come from a truncated page, so coins rows are
 * loaded in full, 500 at a time, unlike the capped lists above. If the
 * coins tables cannot be read yet (migration not applied), Vendors
 * keeps working and the Coins view says so plainly. */
const emptyCoins = (available: boolean): TeaRXCoinsData => ({
  available, startsAt: null, historicalDeliveredCount: 0, pendingOrders: [],
  settlements: [], ledger: [], redemptions: [], vendors: [], weights: [],
});

async function fetchAllRows<T>(make: (from: number, to: number) => unknown): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += LIMIT) {
    const { data, error } = (await make(from, from + LIMIT - 1)) as {
      data: T[] | null; error: { message: string } | null;
    };
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < LIMIT) return rows;
  }
}

async function loadCoins(db: Db): Promise<TeaRXCoinsData> {
  try {
    const { data: program, error: programError } = await db
      .from("tearx_coin_program").select("starts_at").eq("id", true).maybeSingle();
    if (programError) throw new Error(programError.message);
    if (!program) return emptyCoins(true); // tables exist, program not started
    const startsAt = program.starts_at as string;
    const [settlements, ledger, redemptions, vendors, collected, delivered, historical] =
      await Promise.all([
        fetchAllRows<Record<string, string | number>>((from, to) => db.from("tearx_coin_settlements")
          .select("id, order_id, order_total_paise, pool_coins, basis_total_grams, distributed_by, created_at")
          .order("created_at", { ascending: false }).order("id").range(from, to)),
        fetchAllRows<Record<string, string | number | null>>((from, to) => db.from("tearx_coin_ledger")
          .select("id, vendor_account_id, settlement_id, redemption_id, entry_type, coins, order_reference, vendor_grams, basis_total_grams, reason, created_by, created_at")
          .order("created_at", { ascending: false }).order("id").range(from, to)),
        fetchAllRows<Record<string, string | number | null>>((from, to) => db.from("tearx_coin_redemptions")
          .select("id, vendor_account_id, coins, status, payout_id, created_at, decided_at, paid_at")
          .order("created_at", { ascending: false }).order("id").range(from, to)),
        fetchAllRows<Record<string, string>>((from, to) => db.from("tearx_vendor_accounts")
          .select("id, full_name, stall_name, approval_status").order("id").range(from, to)),
        fetchAllRows<Record<string, string | number | null>>((from, to) => db.from("tearx_collection_requests")
          .select("id, vendor_account_id, status, actual_quantity, actual_unit")
          .eq("status", "collected").order("id").range(from, to)),
        // In-program delivered orders, oldest pool first. Reference,
        // total and dates only — the customer jsonb is never selected.
        fetchAllRows<Record<string, string | number>>((from, to) => db.from("ecobrew_orders")
          .select("id, subtotal, status, created_at")
          .eq("status", "delivered").gte("created_at", startsAt)
          .order("created_at").order("id").range(from, to)),
        db.from("ecobrew_orders").select("id", { count: "exact", head: true })
          .eq("status", "delivered").lt("created_at", startsAt),
      ]);
    if (historical.error) throw new Error(historical.error.message);
    const settled = new Set(settlements.map((r) => String(r.order_id)));
    const coinVendors = vendors.map((r) => ({
      id: r.id, fullName: r.full_name, stallName: r.stall_name,
      approvalStatus: r.approval_status,
    }));
    const num = (v: string | number | null) => (v === null ? null : Number(v));
    return {
      available: true, startsAt,
      historicalDeliveredCount: historical.count ?? 0,
      pendingOrders: delivered.filter((r) => !settled.has(String(r.id))).map((r) => ({
        id: String(r.id), total: Number(r.subtotal),
        status: String(r.status), createdAt: String(r.created_at),
      })),
      settlements: settlements.map((r) => ({
        id: String(r.id), orderId: String(r.order_id),
        orderTotalPaise: Number(r.order_total_paise), poolCoins: Number(r.pool_coins),
        basisTotalGrams: Number(r.basis_total_grams),
        distributedBy: String(r.distributed_by), createdAt: String(r.created_at),
      })),
      ledger: ledger.map((r) => ({
        id: String(r.id), vendorAccountId: String(r.vendor_account_id),
        settlementId: r.settlement_id ? String(r.settlement_id) : null,
        redemptionId: r.redemption_id ? String(r.redemption_id) : null,
        entryType: String(r.entry_type), coins: Number(r.coins),
        orderReference: r.order_reference ? String(r.order_reference) : null,
        vendorGrams: num(r.vendor_grams), basisTotalGrams: num(r.basis_total_grams),
        reason: r.reason ? String(r.reason) : null,
        createdBy: r.created_by ? String(r.created_by) : null,
        createdAt: String(r.created_at),
      })),
      redemptions: redemptions.map((r) => ({
        id: String(r.id), vendorAccountId: String(r.vendor_account_id),
        coins: Number(r.coins), status: String(r.status),
        payoutId: r.payout_id ? String(r.payout_id) : null,
        createdAt: String(r.created_at),
        decidedAt: r.decided_at ? String(r.decided_at) : null,
        paidAt: r.paid_at ? String(r.paid_at) : null,
      })),
      vendors: coinVendors,
      weights: eligibleCoinWeights(coinVendors, collected.map((r) => ({
        vendorAccountId: r.vendor_account_id ? String(r.vendor_account_id) : null,
        status: String(r.status),
        actualQuantity: num(r.actual_quantity),
        actualUnit: r.actual_unit ? String(r.actual_unit) : null,
      }))),
    };
  } catch (e) {
    console.error("coins load error:", e instanceof Error ? e.message : e);
    return emptyCoins(false);
  }
}

/** Stable codes the coins RPCs raise, as honest admin-facing sentences.
 *  Anything else is logged server-side and never echoed to the browser. */
const COINS_RPC_ERRORS: Record<string, { error: string; status: number }> = {
  program_not_started: { error: "TeaRX Coins has not started yet — there is no program start point.", status: 409 },
  order_not_found: { error: "Order not found.", status: 404 },
  before_program: { error: "This order was created before TeaRX Coins started, so it never earns a pool.", status: 409 },
  not_delivered: { error: "Only a delivered order's pool can be distributed.", status: 409 },
  already_distributed: { error: "This order's coins were already distributed — a pool is only ever paid out once.", status: 409 },
  pool_too_small: { error: "This order's total is too small to make even one whole coin.", status: 409 },
  no_eligible_vendors: { error: "No approved vendor has collected kg/g patti linked to their account yet, so there is nobody to divide this pool among.", status: 409 },
  vendor_not_found: { error: "Vendor account not found.", status: 404 },
  invalid_adjustment: { error: "Adjustment must be a whole number of coins, not zero, within the allowed bound.", status: 400 },
  reason_required: { error: "A manual adjustment always needs a reason.", status: 400 },
  invalid_reason: { error: "Reason must be 500 characters or fewer.", status: 400 },
  insufficient: { error: "That would take the vendor's available coins below zero.", status: 409 },
  redemption_not_found: { error: "Redemption request not found.", status: 404 },
  invalid_action: { error: "Unknown redemption decision.", status: 400 },
  invalid_transition: { error: "That redemption has already moved on — refresh and check its current status. A request must be approved before it can be marked paid.", status: 409 },
};
function coinsRpcFailure(error: { message?: string; code?: string }, fallback: string) {
  const known = COINS_RPC_ERRORS[(error.message || "").trim()];
  if (known) return bad(known.error, known.status);
  if (error.code === "23505") {
    return bad("That was already recorded — refresh to see the current state.", 409);
  }
  console.error("coins rpc error:", error.message);
  return bad(fallback, 500);
}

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
    const [coins, nextPack] = await Promise.all([loadCoins(db), loadNextPack(db)]);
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
      coins,
      nextPack,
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
 *  { action: "coins:distribute", orderId } — one delivered order's pool,
 *    split by collected weight inside the SQL RPC; never twice.
 *  { action: "coins:adjust", accountId, coins, reason } — signed whole
 *    coins, reason always, available balance can never go below zero.
 *  { action: "coins:redemption", redemptionId, decision: approve|reject|pay }
 *    — pay records the payout and the ledger debit together, in SQL.
 *  { action: "qr:issue"|"qr:revoke", accountId } / { action: "batch:public",
 *    batchId, enabled } / { action: "batch:output", batchId, productSlug,
 *    plannedQty, readyQty, damagedQty, note } / { action:
 *    "batch:apply-stock", batchId, initializeSlugs } / { action:
 *    "shop-order:status", shopOrderId, status } / { action:
 *    "shop-order:note", shopOrderId, adminNote, followUpDate }
 *    — stock moves only inside the SQL RPCs. Vendor email alerts are
 *    best-effort after a successful write and never roll it back.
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
        const { data: previous } = await db.from("tearx_vendor_accounts")
          .select("id, stall_name, approval_status").eq("id", accountId).maybeSingle();
        if (!previous) return bad("Vendor account not found.", 404);
        const { data, error } = await db.from("tearx_vendor_accounts")
          .update({ approval_status: body.status, updated_at: now() })
          .eq("id", accountId).select("id, approval_status");
        if (error) { console.error("vendor approval error:", error.message); return bad("Could not update the vendor account.", 500); }
        if (!data?.length) return bad("Vendor account not found.", 404);
        await audit(db, adminUserId, "account:approval", "account", accountId,
          `Vendor account approval set to ${data[0].approval_status}.`);
        // Best-effort, after the write: only a real transition into approved.
        const emailAlert = await sendVendorAlert(db, approvedAlert(
          { id: accountId, stallName: previous.stall_name },
          previous.approval_status, data[0].approval_status));
        return NextResponse.json(
          { ok: true, emailAlert, account: { id: data[0].id, approvalStatus: data[0].approval_status } }, noStore);
      }
      case "collection:status": {
        const collectionId = uuid(body.collectionId);
        if (!collectionId) return bad("Invalid collection request.");
        if (!isCollectionStatus(body.status)) {
          return bad("Collection status must be new, scheduled, collected or closed.");
        }
        const { data: previous } = await db.from("tearx_collection_requests")
          .select("id, reference, status, planned_date, planned_time, vendor_account_id")
          .eq("id", collectionId).maybeSingle();
        if (!previous) return bad("Collection request not found.", 404);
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
        await sendVendorAlert(db, pickupPlannedAlert(
          { id: collectionId, reference: previous.reference, vendorAccountId: previous.vendor_account_id },
          { status: previous.status, plannedDate: previous.planned_date, plannedTime: previous.planned_time },
          { status: data[0].status, plannedDate: previous.planned_date, plannedTime: previous.planned_time }));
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
        const { data: previous } = await db.from("tearx_collection_requests")
          .select("id, reference, status, planned_date, planned_time, vendor_account_id")
          .eq("id", v.collectionId).maybeSingle();
        if (!previous) return bad("Collection request not found.", 404);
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
        await sendVendorAlert(db, pickupPlannedAlert(
          { id: v.collectionId, reference: previous.reference, vendorAccountId: previous.vendor_account_id },
          { status: previous.status, plannedDate: previous.planned_date, plannedTime: previous.planned_time },
          { status: v.status, plannedDate: v.plannedDate, plannedTime: v.plannedTime }));
        return NextResponse.json(
          { ok: true, collection: { id: data[0].id, status: data[0].status } }, noStore);
      }
      case "collection:bulk": {
        const parsed = parseCollectionBulkInput(body);
        if ("error" in parsed) return bad(parsed.error);
        const { ids, fields } = parsed.value;
        const { data: found, error: lookupError } = await db
          .from("tearx_collection_requests")
          .select("id, reference, status, planned_date, planned_time, vendor_account_id")
          .in("id", ids);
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
        // One alert per linked vendor whose own plan really changed.
        await sendVendorAlerts(db, (found || []).map((c) => pickupPlannedAlert(
          { id: c.id, reference: c.reference, vendorAccountId: c.vendor_account_id },
          { status: c.status, plannedDate: c.planned_date, plannedTime: c.planned_time },
          {
            status: ("status" in fields ? fields.status : c.status) as string,
            plannedDate: ("plannedDate" in fields ? fields.plannedDate : c.planned_date) as string | null,
            plannedTime: ("plannedTime" in fields ? fields.plannedTime : c.planned_time) as string | null,
          })));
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
      case "coins:distribute": {
        const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
        if (!orderId || orderId.length > 200) return bad("Invalid order.");
        const { data, error } = await db.rpc("tearx_coins_distribute_order", {
          p_order_id: orderId, p_admin: adminUserId,
        });
        if (error) return coinsRpcFailure(error, "Could not distribute this order's coins.");
        // Alert each credited vendor from their own ledger row only.
        const settlementId = (data as { settlement_id?: string } | null)?.settlement_id;
        if (settlementId) {
          const { data: ledger } = await db.from("tearx_coin_ledger")
            .select("id, vendor_account_id, coins, order_reference")
            .eq("settlement_id", settlementId).eq("entry_type", "order_credit");
          await sendVendorAlerts(db, (ledger || []).map((e) => coinsCreditedAlert({
            id: e.id, vendorAccountId: e.vendor_account_id,
            coins: Number(e.coins), orderReference: e.order_reference,
          })));
        }
        return NextResponse.json({ ok: true, coins: data }, noStore);
      }
      case "coins:adjust": {
        const accountId = uuid(body.accountId);
        if (!accountId) return bad("Invalid vendor account.");
        const coins = body.coins;
        if (typeof coins !== "number" || !Number.isInteger(coins) || coins === 0
          || Math.abs(coins) > MAX_MANUAL_ADJUSTMENT_COINS) {
          return bad(`Adjustment must be a whole number of coins, not zero, and at most ${MAX_MANUAL_ADJUSTMENT_COINS.toLocaleString("en-IN")} either way.`);
        }
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        if (!reason) return bad("A manual adjustment always needs a reason.");
        if (reason.length > 500) return bad("Reason must be 500 characters or fewer.");
        const { data, error } = await db.rpc("tearx_coins_adjust", {
          p_vendor: accountId, p_coins: coins, p_reason: reason, p_admin: adminUserId,
        });
        if (error) return coinsRpcFailure(error, "Could not record the adjustment.");
        return NextResponse.json({ ok: true, coins: data }, noStore);
      }
      case "coins:redemption": {
        const redemptionId = uuid(body.redemptionId);
        if (!redemptionId) return bad("Invalid redemption request.");
        if (body.decision !== "approve" && body.decision !== "reject" && body.decision !== "pay") {
          return bad("Decision must be approve, reject or pay.");
        }
        const { data, error } = await db.rpc("tearx_coins_decide_redemption", {
          p_id: redemptionId, p_action: body.decision, p_admin: adminUserId,
        });
        if (error) return coinsRpcFailure(error, "Could not update the redemption request.");
        const r = data as { id: string; vendor_account_id: string; coins: number; status: string } | null;
        if (r) await sendVendorAlert(db, redemptionAlert({
          id: r.id, vendorAccountId: r.vendor_account_id,
          coins: Number(r.coins), status: r.status,
        }));
        return NextResponse.json({ ok: true, coins: data }, noStore);
      }

      case "qr:issue":
      case "qr:revoke": {
        const accountId = uuid(body.accountId);
        if (!accountId) return bad("Invalid vendor account.");
        const { data: account } = await db.from("tearx_vendor_accounts")
          .select("id, approval_status").eq("id", accountId).maybeSingle();
        if (!account) return bad("Vendor account not found.", 404);
        if (body.action === "qr:revoke") {
          const { data, error } = await db.from("tearx_vendor_qr_cards")
            .update({ revoked_at: now() }).eq("vendor_account_id", accountId)
            .select("vendor_account_id, token, issued_at, revoked_at");
          if (error) { console.error("qr revoke error:", error.message); return bad("Could not revoke the QR card.", 500); }
          if (!data?.length) return bad("This vendor has no QR card yet.", 404);
          await audit(db, adminUserId, "qr:revoke", "account", accountId, "Vendor QR card revoked.");
          return NextResponse.json({ ok: true, card: data[0] }, noStore);
        }
        if (account.approval_status !== "approved") {
          return bad("Only an approved vendor gets a QR card.", 409);
        }
        const { data: existing } = await db.from("tearx_vendor_qr_cards")
          .select("vendor_account_id, token, issued_at, revoked_at")
          .eq("vendor_account_id", accountId).maybeSingle();
        if (existing && !existing.revoked_at) {
          return NextResponse.json({ ok: true, card: existing }, noStore);
        }
        // A revoked card is reissued with a FRESH token, so old prints stay dead.
        const fields = { token: randomUUID(), issued_at: now(), revoked_at: null };
        const { data, error } = existing
          ? await db.from("tearx_vendor_qr_cards").update(fields)
              .eq("vendor_account_id", accountId)
              .select("vendor_account_id, token, issued_at, revoked_at")
          : await db.from("tearx_vendor_qr_cards")
              .insert({ vendor_account_id: accountId, ...fields })
              .select("vendor_account_id, token, issued_at, revoked_at");
        if (error || !data?.length) { console.error("qr issue error:", error?.message); return bad("Could not issue the QR card.", 500); }
        await audit(db, adminUserId, "qr:issue", "account", accountId,
          existing ? "Vendor QR card reissued with a fresh token." : "Vendor QR card issued.");
        return NextResponse.json({ ok: true, card: data[0] }, noStore);
      }
      case "batch:public": {
        const batchId = uuid(body.batchId);
        if (!batchId || typeof body.enabled !== "boolean") return bad("Invalid batch public setting.");
        const { data, error } = await db.from("tearx_production_batches")
          .update({ public_enabled: body.enabled, updated_at: now() })
          .eq("id", batchId).select("id, code, public_enabled");
        if (error) { console.error("batch public error:", error.message); return bad("Could not change the public batch page.", 500); }
        if (!data?.length) return bad("Production batch not found.", 404);
        await audit(db, adminUserId, "batch:public", "batch", batchId,
          `Batch ${data[0].code} public page ${body.enabled ? "enabled" : "disabled"}.`);
        return NextResponse.json({ ok: true, batch: data[0] }, noStore);
      }
      case "batch:output": {
        const batchId = uuid(body.batchId);
        const slug = typeof body.productSlug === "string" ? body.productSlug : "";
        const qty = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1000000 ? v : null;
        const planned = qty(body.plannedQty), ready = qty(body.readyQty), damaged = qty(body.damagedQty);
        const note = body.note === null || body.note === undefined || body.note === "" ? null
          : typeof body.note === "string" && body.note.trim().length <= 500 ? body.note.trim() : undefined;
        if (!batchId || !slug || planned === null || ready === null || damaged === null || note === undefined) {
          return bad("Batch output needs a batch, a real product and whole quantities of 0 or more.");
        }
        const [{ data: batch }, { data: product }, { data: existing }] = await Promise.all([
          db.from("tearx_production_batches").select("id, code").eq("id", batchId).maybeSingle(),
          db.from("ecobrew_products").select("slug, name").eq("slug", slug).maybeSingle(),
          db.from("tearx_batch_outputs").select("applied_qty")
            .eq("batch_id", batchId).eq("product_slug", slug).maybeSingle(),
        ]);
        if (!batch) return bad("Production batch not found.", 404);
        if (!product) return bad("That product is not in the store catalogue.", 404);
        if (existing && ready < Number(existing.applied_qty)) {
          return bad(`Ready cannot go below the ${existing.applied_qty} unit(s) already applied to store stock.`, 409);
        }
        const { error } = await db.from("tearx_batch_outputs").upsert({
          batch_id: batchId, product_slug: slug, planned_qty: planned,
          ready_qty: ready, damaged_qty: damaged, note, updated_at: now(),
        }, { onConflict: "batch_id,product_slug" });
        if (error) { console.error("batch output error:", error.message); return bad("Could not save the batch output.", 500); }
        await audit(db, adminUserId, "batch:output", "batch", batchId,
          `Batch ${batch.code} output saved for ${slug}: planned ${planned}, ready ${ready}, damaged ${damaged}.`);
        return NextResponse.json({ ok: true }, noStore);
      }
      case "batch:apply-stock": {
        const batchId = uuid(body.batchId);
        if (!batchId) return bad("Invalid production batch.");
        const initialize = Array.isArray(body.initializeSlugs)
          ? body.initializeSlugs.filter((x): x is string => typeof x === "string").slice(0, 100) : [];
        const { data, error } = await db.rpc("tearx_batch_apply_stock", {
          p_batch_id: batchId, p_admin: adminUserId, p_initialize_slugs: initialize,
        });
        if (error) {
          const code = (error.message || "").trim();
          if (code === "untracked_stock") return bad("A product in this batch has no tracked store count. Tick its initialize box only if the store count should start at the units applied now — nothing was applied.", 409);
          if (code === "batch_not_found") return bad("Production batch not found.", 404);
          console.error("batch apply error:", error.message);
          return bad("Could not apply batch stock — nothing was changed.", 500);
        }
        return NextResponse.json({ ok: true, result: data }, noStore);
      }
      case "shop-order:status": {
        const shopOrderId = uuid(body.shopOrderId);
        if (!shopOrderId || !(SHOP_ORDER_STATUSES as readonly string[]).includes(body.status as string)) {
          return bad("Invalid shop order or status.");
        }
        const { data, error } = await db.rpc("tearx_shop_order_transition", {
          p_id: shopOrderId, p_status: body.status, p_admin: adminUserId,
        });
        if (error) {
          const code = (error.message || "").trim();
          if (code === "insufficient_stock") return bad("Tracked store stock is below this order, so it was not approved and no stock moved. Make or apply more stock first, or keep it in review.", 409);
          if (code === "invalid_transition") return bad("That shop order cannot move there from its current stage — refresh and check.", 409);
          if (code === "shop_order_not_found") return bad("Shop order not found.", 404);
          console.error("shop order transition error:", error.message);
          return bad("Could not move the shop order — nothing was changed.", 500);
        }
        return NextResponse.json({ ok: true, result: data }, noStore);
      }
      case "shop-order:note": {
        const shopOrderId = uuid(body.shopOrderId);
        const adminNote = body.adminNote === null || body.adminNote === "" ? null
          : typeof body.adminNote === "string" && body.adminNote.trim().length <= 1000 ? body.adminNote.trim() : undefined;
        const followUp = body.followUpDate === null || body.followUpDate === "" ? null
          : typeof body.followUpDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.followUpDate) ? body.followUpDate : undefined;
        if (!shopOrderId || adminNote === undefined || followUp === undefined) return bad("Invalid shop order note.");
        const { data: order } = await db.from("tearx_shop_orders")
          .select("id, reference").eq("id", shopOrderId).maybeSingle();
        if (!order) return bad("Shop order not found.", 404);
        const { error } = await db.from("tearx_vendor_admin_meta").upsert({
          entity_type: "shop_order", entity_id: shopOrderId,
          admin_note: adminNote, follow_up_date: followUp, updated_at: now(),
        }, { onConflict: "entity_type,entity_id" });
        if (error) { console.error("shop order note error:", error.message); return bad("Could not save the private note.", 500); }
        await audit(db, adminUserId, "shop-order:note", "shop_order", shopOrderId,
          `Shop order ${order.reference} private note or follow-up updated.`);
        return NextResponse.json({ ok: true }, noStore);
      }
      default:
        return bad("Unknown action.");
    }
  } catch (e) {
    console.error("admin vendors write error", e);
    return bad("Server error.", 500);
  }
}
