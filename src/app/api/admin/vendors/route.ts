import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import {
  UUID_RE, isCollectionStatus, isVendorApprovalStatus, parseVendorPayoutInput,
} from "@/lib/validation";
import type { VendorSubmissions } from "@/lib/types";

/**
 * TeaRX Vendors for the admin panel: public-form submissions, vendor
 * portal accounts and admin-entered payout records.
 *
 * The submission tables are public insert-only and portal rows are
 * own-row-only under RLS; phone numbers reach the browser only here,
 * after adminGuard has verified a signed-in database admin, via the
 * existing server-only Supabase client. Writes are three validated
 * actions (approval, collection status, payout record) — no deletes,
 * and a payout is only ever a record of money already paid, never a
 * balance or a formula.
 */
const LIMIT = 500;
const noStore = { headers: { "Cache-Control": "no-store" } };
const bad = (error: string, status = 400) =>
  NextResponse.json({ ok: false, error }, { status, ...noStore });

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const db = getSupabaseServer();
    const [signups, collections, retailers, accounts, payouts] = await Promise.all([
      db.from("tearx_vendor_signups")
        .select("id, reference, full_name, stall_name, phone, area, city, daily_quantity, collection_time, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).limit(LIMIT),
      db.from("tearx_collection_requests")
        .select("id, reference, full_name, phone, area, ready_quantity, preferred_date, preferred_time, notes, status, vendor_account_id, created_at", { count: "exact" })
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
    ]);
    const failed = [signups, collections, retailers, accounts, payouts].find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json({ ok: false, error: failed.error.message }, { status: 500, ...noStore });
    }
    const vendors: VendorSubmissions = {
      signups: (signups.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, stallName: r.stall_name,
        phone: r.phone, area: r.area, city: r.city, dailyQuantity: r.daily_quantity,
        collectionTime: r.collection_time, status: r.status, createdAt: r.created_at,
      })),
      collections: (collections.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, phone: r.phone,
        area: r.area, readyQuantity: r.ready_quantity, preferredDate: r.preferred_date,
        preferredTime: r.preferred_time, notes: r.notes, status: r.status, createdAt: r.created_at,
        vendorAccountId: r.vendor_account_id ?? null,
      })),
      retailers: (retailers.data || []).map((r) => ({
        id: r.id, reference: r.reference, fullName: r.full_name, businessName: r.business_name,
        businessType: r.business_type, phone: r.phone, email: r.email, area: r.area,
        interest: r.interest, status: r.status, createdAt: r.created_at,
      })),
      accounts: (accounts.data || []).map((r) => ({
        id: r.id, email: r.email, fullName: r.full_name, stallName: r.stall_name,
        phone: r.phone, area: r.area, city: r.city, dailyQuantity: r.daily_quantity,
        collectionTime: r.collection_time, approvalStatus: r.approval_status,
        createdAt: r.created_at, updatedAt: r.updated_at,
      })),
      payouts: (payouts.data || []).map((r) => ({
        id: r.id, vendorAccountId: r.vendor_account_id, amount: Number(r.amount),
        payoutDate: r.payout_date, period: r.period, note: r.note, createdAt: r.created_at,
      })),
      counts: {
        signups: signups.count ?? signups.data?.length ?? 0,
        collections: collections.count ?? collections.data?.length ?? 0,
        retailers: retailers.count ?? retailers.data?.length ?? 0,
        accounts: accounts.count ?? accounts.data?.length ?? 0,
        payouts: payouts.count ?? payouts.data?.length ?? 0,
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
 */
export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") {
    return bad("Invalid request.");
  }
  const db = getSupabaseServer();
  const uuid = (v: unknown) => (typeof v === "string" && UUID_RE.test(v) ? v : null);
  try {
    switch (body.action) {
      case "account:approval": {
        const accountId = uuid(body.accountId);
        if (!accountId) return bad("Invalid vendor account.");
        if (!isVendorApprovalStatus(body.status)) {
          return bad("Approval status must be pending, approved or rejected.");
        }
        const { data, error } = await db.from("tearx_vendor_accounts")
          .update({ approval_status: body.status, updated_at: new Date().toISOString() })
          .eq("id", accountId).select("id, approval_status");
        if (error) { console.error("vendor approval error:", error.message); return bad("Could not update the vendor account.", 500); }
        if (!data?.length) return bad("Vendor account not found.", 404);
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
          .eq("id", collectionId).select("id, status");
        if (error) { console.error("collection status error:", error.message); return bad("Could not update the collection request.", 500); }
        if (!data?.length) return bad("Collection request not found.", 404);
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
        return NextResponse.json({ ok: true, payout: {
          id: r.id, vendorAccountId: r.vendor_account_id, amount: Number(r.amount),
          payoutDate: r.payout_date, period: r.period, note: r.note, createdAt: r.created_at,
        } }, noStore);
      }
      default:
        return bad("Unknown action.");
    }
  } catch (e) {
    console.error("admin vendors write error", e);
    return bad("Server error.", 500);
  }
}
