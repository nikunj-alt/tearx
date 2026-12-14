/**
 * TeaRX next pack, pure rules shared by the admin UI, the public QR pages
 * and the tests. The database stays the authority for every write (see
 * supabase/migrations/20261214020000_tearx_next_pack.sql); this module only
 * decides when an alert exists, what a badge means, what a public page may
 * show, and how stock/shop numbers read. Nothing here invents a number:
 * untracked stock is "not counted", bags/buckets never become kilograms,
 * and a badge carries no money benefit.
 */
import { collectionGrams } from "./coins.ts";

export const MAIN_SITE = "https://tearx.vercel.app";
export const VENDORS_SITE = "https://tearx-vendors.vercel.app";
export const vendorQrUrl = (token: string) => `${MAIN_SITE}/v/${token}`;
export const batchQrUrl = (token: string) => `${MAIN_SITE}/batch/${token}`;

/* ---------------------------------------------------------------- badges */
export interface VendorBadge { id: string; label: string; grams: number }
/** Recognition only — no coins, cash or discount is attached to a badge. */
export const VENDOR_BADGES: VendorBadge[] = [
  { id: "first", label: "First Collection", grams: 1 },
  { id: "5kg", label: "5 kg Club", grams: 5_000 },
  { id: "25kg", label: "25 kg Club", grams: 25_000 },
  { id: "100kg", label: "100 kg Club", grams: 100_000 },
];
/** Badges earned by real collected kg/g weight (grams). Bag/bucket-only
 *  vendors earn none here, because those units have no fixed weight. */
export const badgesForGrams = (grams: number): VendorBadge[] =>
  Number.isFinite(grams) && grams > 0
    ? VENDOR_BADGES.filter((b) => grams >= b.grams)
    : [];
export const topBadge = (grams: number): VendorBadge | null =>
  badgesForGrams(grams).at(-1) ?? null;
export const formatKg = (grams: number) =>
  `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(grams / 1000)} kg`;

/** Real collected grams for one vendor from collection rows. */
export function vendorGramsFromCollections(
  vendorAccountId: string,
  collections: Array<{
    vendorAccountId: string | null; status: string;
    actualQuantity: number | null; actualUnit: string | null;
  }>,
): number {
  let grams = 0;
  for (const c of collections) {
    if (c.vendorAccountId !== vendorAccountId || c.status !== "collected") continue;
    grams += collectionGrams(c.actualQuantity, c.actualUnit) ?? 0;
  }
  return grams;
}

/* ------------------------------------------------------------ email alerts */
export type EmailAlertKind =
  | "approved" | "pickup_planned" | "coins_credited" | "redemption_update";
export interface EmailAlert {
  dedupeKey: string; vendorAccountId: string; kind: EmailAlertKind;
  entityType: string; entityId: string | null;
  subject: string; text: string;
}
const sign = [
  "",
  "Open your TeaRX vendor portal: " + VENDORS_SITE + "/portal",
  "TeaRX — turning chai waste into worth.",
].join("\n");

/** Approval alerts exist only for a real transition into approved. */
export function approvedAlert(
  vendor: { id: string; stallName: string },
  previousStatus: string, nextStatus: string,
): EmailAlert | null {
  if (nextStatus !== "approved" || previousStatus === "approved") return null;
  return {
    dedupeKey: `approved:${vendor.id}`,
    vendorAccountId: vendor.id, kind: "approved",
    entityType: "account", entityId: vendor.id,
    subject: "Your TeaRX vendor account is approved",
    text: `Good news — ${vendor.stallName} is now an approved TeaRX chai vendor.\n\nYou can request chai patti collections and see your collections, coins and payout records in the portal.${sign}`,
  };
}

export interface PickupState {
  status: string; plannedDate: string | null; plannedTime: string | null;
}
/** A pickup alert exists only when a linked collection gains or changes a
 *  real planned date/time while it is still open. Clearing a plan, closing
 *  a request or re-saving the same plan emails nobody. The dedupe key
 *  carries the plan itself, so a new time is a new alert and a retry of the
 *  same time is not. */
export function pickupPlannedAlert(
  collection: { id: string; reference: string; vendorAccountId: string | null },
  previous: PickupState, next: PickupState,
): EmailAlert | null {
  if (!collection.vendorAccountId) return null;
  if (next.status === "collected" || next.status === "closed") return null;
  if (!next.plannedDate && !next.plannedTime) return null;
  if (previous.plannedDate === next.plannedDate
    && previous.plannedTime === next.plannedTime
    && previous.status === next.status) return null;
  if (previous.plannedDate === next.plannedDate
    && previous.plannedTime === next.plannedTime
    && next.status !== "scheduled") return null;
  const when = [next.plannedDate, next.plannedTime].filter(Boolean).join(" · ");
  return {
    dedupeKey: `pickup:${collection.id}:${next.plannedDate ?? ""}:${next.plannedTime ?? ""}:${next.status}`,
    vendorAccountId: collection.vendorAccountId, kind: "pickup_planned",
    entityType: "collection", entityId: collection.id,
    subject: `TeaRX pickup planned — ${collection.reference}`,
    text: `Your chai patti pickup ${collection.reference} is planned for ${when}.\n\nPlease keep the used chai patti ready. If the time does not work, reply to this email.${sign}`,
  };
}

/** One alert per real ledger credit. The order reference is the vendor's own
 *  ledger reference; no customer name, address or order contents ever ride
 *  along. */
export function coinsCreditedAlert(entry: {
  id: string; vendorAccountId: string; coins: number; orderReference: string | null;
}): EmailAlert | null {
  if (!Number.isInteger(entry.coins) || entry.coins <= 0) return null;
  return {
    dedupeKey: `coins:${entry.id}`,
    vendorAccountId: entry.vendorAccountId, kind: "coins_credited",
    entityType: "coin_ledger", entityId: entry.id,
    subject: `TeaRX Coins credited — ${entry.coins} coins`,
    text: `${entry.coins} TeaRX Coins were credited to your wallet from a delivered TeaRX order${entry.orderReference ? ` (${entry.orderReference})` : ""}.\n\n200 coins = ₹20. Your portal shows the full ledger and what you can redeem.${sign}`,
  };
}

export function redemptionAlert(redemption: {
  id: string; vendorAccountId: string; coins: number; status: string;
}): EmailAlert | null {
  const lines: Record<string, string> = {
    approved: "was approved. TeaRX will pay it out and record the payout in your portal.",
    rejected: "was not approved, so those coins are available in your wallet again.",
    paid: "was paid. The payout record is in your portal.",
  };
  const line = lines[redemption.status];
  if (!line) return null;
  return {
    dedupeKey: `redemption:${redemption.id}:${redemption.status}`,
    vendorAccountId: redemption.vendorAccountId, kind: "redemption_update",
    entityType: "redemption", entityId: redemption.id,
    subject: `TeaRX Coins redemption ${redemption.status}`,
    text: `Your redemption of ${redemption.coins} TeaRX Coins (₹${redemption.coins / 10}) ${line}${sign}`,
  };
}

/* -------------------------------------------------------- public privacy */
/** A collection "area" is free text a person typed. The public batch page
 *  shows areas, so anything that looks like a phone, email or long number
 *  is dropped whole rather than trimmed into something still identifying. */
export function publicArea(area: string | null | undefined): string | null {
  const text = (area ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 2 || text.length > 80) return null;
  if (/@/.test(text)) return null;
  if (/(?:\+?\d[\s-]?){7,}/.test(text)) return null; // phone-like run
  return text;
}

export interface PublicBatchCollection {
  area: string; status: string;
  actualQuantity: number | null; actualUnit: string | null;
}
/** What /batch/[token] may say about its chai patti: distinct safe areas,
 *  real collected kg/g weight, bag/bucket counts in their own units and a
 *  collection count. Names, phones, notes and CO2 claims cannot enter —
 *  they are not fields of the input. */
export function publicBatchPatti(collections: PublicBatchCollection[]) {
  const collected = collections.filter((c) => c.status === "collected");
  let grams = 0, bags = 0, buckets = 0;
  for (const c of collected) {
    grams += collectionGrams(c.actualQuantity, c.actualUnit) ?? 0;
    if (c.actualUnit === "bag" && c.actualQuantity) bags += c.actualQuantity;
    if (c.actualUnit === "bucket" && c.actualQuantity) buckets += c.actualQuantity;
  }
  return {
    collections: collected.length,
    areas: [...new Set(collected.map((c) => publicArea(c.area)).filter(Boolean))] as string[],
    grams, bags, buckets,
  };
}

/** The whole public vendor card. Stall and city only — never a phone, email,
 *  area, coin balance or note, because none of them are accepted here. */
export function publicVendorCard(input: {
  stallName: string; city: string; approvalStatus: string;
  revoked: boolean; grams: number; collectedCount: number;
}) {
  if (input.revoked || input.approvalStatus !== "approved") return null;
  return {
    stallName: input.stallName,
    city: publicArea(input.city),
    badge: topBadge(input.grams)?.label ?? null,
    badges: badgesForGrams(input.grams).map((b) => b.label),
    grams: Math.max(0, input.grams),
    collectedCount: Math.max(0, input.collectedCount),
  };
}

/* ------------------------------------------------------------- stock/shop */
export interface BatchOutputLike {
  plannedQty: number; readyQty: number; damagedQty: number; appliedQty: number;
}
export const unappliedReady = (o: BatchOutputLike) =>
  Math.max(0, o.readyQty - o.appliedQty);

/** Store stock reading for one product: the tracked count when there is one
 *  (null stays null — untracked is never shown as zero), plus ready units
 *  still sitting in batches, kept visibly separate. */
export function stockReading(stockCount: number | null, outputs: BatchOutputLike[]) {
  const unapplied = outputs.reduce((s, o) => s + unappliedReady(o), 0);
  return {
    tracked: stockCount !== null,
    storeStock: stockCount,
    unappliedReady: unapplied,
    /** Only meaningful when tracked; null otherwise. */
    stockLeftIfApplied: stockCount === null ? null : stockCount + unapplied,
  };
}

export const SHOP_ORDER_STATUSES = [
  "new", "reviewing", "approved", "in_production", "ready", "fulfilled", "cancelled",
] as const;
export type ShopOrderStatus = (typeof SHOP_ORDER_STATUSES)[number];
/** Mirror of tearx_shop_order_transition; the SQL refuses anything else. */
export const SHOP_ORDER_TRANSITIONS: Record<string, string[]> = {
  new: ["reviewing", "approved", "cancelled"],
  reviewing: ["approved", "cancelled"],
  approved: ["in_production", "ready", "cancelled"],
  in_production: ["ready", "cancelled"],
  ready: ["fulfilled", "cancelled"],
  fulfilled: [],
  cancelled: [],
};
export const canTransitionShopOrder = (from: string, to: string) =>
  from === to || (SHOP_ORDER_TRANSITIONS[from] ?? []).includes(to);

/** Snapshot total check: lines priced at submit time, never re-priced. */
export const shopOrderTotal = (
  items: Array<{ unitPriceInr: number; quantity: number }>,
) => Math.round(items.reduce((s, i) => s + i.unitPriceInr * i.quantity, 0) * 100) / 100;

/* ---------------------------------------------------------------- uploads */
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Proof photos are narrower than product images: no GIF, 5 MiB, and the
 *  type must be the sniffed magic-byte type, never the client's claim. */
export function proofUploadProblem(
  sizeBytes: number, sniffed: { contentType: string; extension: string } | null,
  caption: string | null,
): string | null {
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) return "The photo is empty.";
  if (sizeBytes > PROOF_MAX_BYTES) return "Photo must be 5 MB or smaller.";
  if (!sniffed || !(PROOF_TYPES as readonly string[]).includes(sniffed.contentType)) {
    return "Only JPEG, PNG or WebP photos are allowed.";
  }
  if (caption !== null && caption.length > 300) return "Caption must be 300 characters or fewer.";
  return null;
}
export const proofStoragePath = (collectionId: string, photoId: string, extension: string) =>
  `${collectionId}/${photoId}.${extension === "jpg" ? "jpg" : extension}`;

/* -------------------------------------------------------------- analytics */
export interface AnalyticsLike {
  collected_count?: number; total_grams?: number;
  funnel?: { requests?: number };
  coins?: { credited?: number; redeemed_paid?: number; liability_coins?: number };
  shops?: { enquiries?: number; orders?: number };
  batches?: { count?: number };
}
/** True when the range really holds nothing — the UI then says so plainly
 *  instead of drawing empty charts that look like data. */
export function analyticsIsEmpty(a: AnalyticsLike | null | undefined): boolean {
  if (!a) return true;
  return !a.collected_count && !a.total_grams && !a.funnel?.requests
    && !a.coins?.credited && !a.coins?.redeemed_paid && !a.coins?.liability_coins
    && !a.shops?.enquiries && !a.shops?.orders && !a.batches?.count;
}

/** Deliver one claimed alert, with every side effect injected so tests stub
 *  the database and the mailer (no test email ever reaches a real person).
 *  The claim is the dedupe: null means already sent or in flight, so nothing
 *  is sent. A failed send is marked failed — claimable again later — and is
 *  never reported as sent. This never throws: an alert must not roll back
 *  or fail the admin write that already succeeded. */
export async function deliverEmailAlert(
  alert: EmailAlert | null,
  deps: {
    recipient: (vendorAccountId: string) => Promise<string | null>;
    claim: (alert: EmailAlert) => Promise<string | null>;
    mark: (id: string, status: "sent" | "failed", errorCode: string | null) => Promise<void>;
    send: (mail: { to: string; subject: string; text: string }) => Promise<boolean>;
  },
): Promise<"skipped" | "duplicate" | "sent" | "failed"> {
  if (!alert) return "skipped";
  let id: string | null = null;
  try {
    id = await deps.claim(alert);
    if (!id) return "duplicate";
    const to = await deps.recipient(alert.vendorAccountId);
    if (!to) {
      await deps.mark(id, "failed", "no_recipient");
      return "failed";
    }
    const sent = await deps.send({ to, subject: alert.subject, text: alert.text });
    await deps.mark(id, sent ? "sent" : "failed", sent ? null : "send_failed");
    return sent ? "sent" : "failed";
  } catch {
    if (id) {
      try { await deps.mark(id, "failed", "alert_error"); } catch { /* logged by caller */ }
    }
    return "failed";
  }
}
