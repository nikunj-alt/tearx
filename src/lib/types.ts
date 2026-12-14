export type Category = "pen-stands" | "stationery" | "furniture" | "decor";

export interface Product {
  slug: string;
  name: string;
  category: Category;
  price: number; // in INR
  shortDescription: string;
  description: string;
  image: string; // path under /public/products
  impact?: string; // e.g. "≈ 40 cups of chaipatti per stand"
  inStock: boolean;
  /** Units on hand; null = untracked (inStock flag alone decides). */
  stockCount: number | null;
  featured?: boolean;
  related?: string[];
}

export interface CartItem {
  slug: string;
  qty: number;
}

export interface CustomerDetails {
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
}

export type PaymentMethod = "cod" | "card";

export type OrderStatus = "pending" | "approved" | "in_transit" | "delivered" | "cancelled";

export interface Order {
  id: string;
  userId?: string; // owning account's unique ID (when logged in)
  items: CartItem[];
  /** Total charged (merchandise + shipping) — the column every reader
   *  already treats as the order total. Breakdown below, when recorded. */
  subtotal: number;
  merchandiseSubtotal?: number;
  shippingFee?: number;
  customer: CustomerDetails;
  createdAt: string;
  status: OrderStatus; // lifecycle, managed from the admin panel
  deliveryDate?: string | null; // ISO date set by admin when approved/shipped
  paymentMethod?: PaymentMethod;
}

export interface ContactMessage {
  id: string;
  userId?: string | null;
  name: string;
  email: string;
  message: string;
  reply?: string;
  repliedAt?: string | null;
  createdAt: string;
}

export interface ProcessStep {
  n: number;
  title: string;
  body: string;
}

/** Private TeaRX Vendors submissions — admin API only, never public.
 *  adminNote/followUpDate and collection routing fields come from the
 *  admin-only operations tables, never from vendor-readable rows. Stored
 *  rows may carry legacy status values, so row types keep status (and
 *  priority) as string and writes are allowlist-checked against the
 *  status types below. */
export type VendorSignupStatus = "new" | "contacted" | "active" | "paused" | "closed";
export type RetailerStatus = "new" | "contacted" | "stocking" | "closed";
export interface VendorSignup {
  id: string; reference: string; fullName: string; stallName: string;
  phone: string; area: string; city: string; dailyQuantity: string;
  collectionTime: string | null; status: string; createdAt: string;
  adminNote: string | null; followUpDate: string | null;
}
export type VendorApprovalStatus = "pending" | "approved" | "rejected";
/** Internal collection statuses; the UI labels them Requested / Confirmed /
 *  Collected / Closed. */
export type CollectionStatus = "new" | "scheduled" | "collected" | "closed";
export type CollectionPriority = "low" | "normal" | "high" | "urgent";
export type CollectionActualUnit = "kg" | "g" | "bag" | "bucket";
export interface CollectionRequest {
  id: string; reference: string; fullName: string; phone: string;
  area: string; readyQuantity: string; preferredDate: string | null;
  preferredTime: string | null; notes: string | null; status: string; createdAt: string;
  /** Portal account that made the request; null for public-form requests. */
  vendorAccountId: string | null;
  /** Admin-set plan/outcome on the collection row (the linked vendor may
   *  read their own). Actual quantity and unit are both set or both null. */
  plannedDate: string | null; plannedTime: string | null;
  actualQuantity: number | null; actualUnit: string | null;
  collectedDate: string | null;
  /** Private routing, admin-only table; priority defaults to "normal". */
  assignee: string | null; routeLabel: string | null; priority: string;
  adminNote: string | null; conditionNote: string | null; batchId: string | null;
}
/** Vendor portal account (id = auth user id) — admin API only. */
export interface VendorAccount {
  id: string; email: string; fullName: string; stallName: string;
  phone: string; area: string; city: string; dailyQuantity: string;
  collectionTime: string | null; approvalStatus: string;
  createdAt: string; updatedAt: string;
  adminNote: string | null; followUpDate: string | null;
}
export type ProductionBatchStatus = "planned" | "in_production" | "drying" | "ready" | "closed";
/** One admin-tracked production batch collected patti can be assigned to. */
export interface ProductionBatch {
  id: string; code: string; batchDate: string; status: string;
  note: string | null; createdAt: string; updatedAt: string;
}
/** One successful admin vendor write; summaries carry no phones, emails or
 *  note bodies. */
export interface VendorAuditEntry {
  id: string; adminUserId: string; action: string; entityType: string;
  entityId: string | null; summary: string; createdAt: string;
}
/** One admin-entered record of a payout that was actually made. A manual
 *  cash record has no formula behind it; a paid TeaRX Coins redemption
 *  also writes one of these, linked from the redemption row. */
export interface VendorPayout {
  id: string; vendorAccountId: string; amount: number; payoutDate: string;
  period: string | null; note: string | null; createdAt: string;
}
export interface RetailerEnquiry {
  id: string; reference: string; fullName: string; businessName: string;
  businessType: string; phone: string; email: string | null; area: string;
  interest: string | null; status: string; createdAt: string;
  adminNote: string | null; followUpDate: string | null;
}
/** TeaRX Coins, admin API only. The SQL RPCs are the authority for every
 *  write (see src/lib/coins.ts for the rules); these rows are loaded in
 *  full, paginated, so balances never come from a truncated page. A
 *  pending order carries its reference, total and dates only — never
 *  anything about the customer. */
export interface CoinPendingOrder {
  id: string; total: number; status: string; createdAt: string;
}
export interface CoinSettlement {
  id: string; orderId: string; orderTotalPaise: number; poolCoins: number;
  basisTotalGrams: number; distributedBy: string; createdAt: string;
}
export interface CoinLedgerEntry {
  id: string; vendorAccountId: string; settlementId: string | null;
  redemptionId: string | null; entryType: string; coins: number;
  orderReference: string | null; vendorGrams: number | null;
  basisTotalGrams: number | null; reason: string | null;
  createdBy: string | null; createdAt: string;
}
export interface CoinRedemption {
  id: string; vendorAccountId: string; coins: number; status: string;
  payoutId: string | null; createdAt: string;
  decidedAt: string | null; paidAt: string | null;
}
export interface TeaRXCoinsData {
  /** False when the coins tables could not be read (e.g. the migration
   *  has not been applied yet) — the rest of Vendors still works. */
  available: boolean;
  /** When the program started; only orders created from here count. */
  startsAt: string | null;
  /** Delivered orders from before the start point, excluded for good. */
  historicalDeliveredCount: number;
  /** Delivered, in-program, not yet distributed, oldest first. */
  pendingOrders: CoinPendingOrder[];
  settlements: CoinSettlement[];
  ledger: CoinLedgerEntry[];
  redemptions: CoinRedemption[];
  /** Every portal account, minimal fields, so coin rows always have a
   *  name even when the accounts list itself is truncated. */
  vendors: Array<{ id: string; fullName: string; stallName: string; approvalStatus: string }>;
  /** Current eligible weight per approved vendor, computed server-side
   *  from every collected kg/g collection, not just the loaded page. */
  weights: Array<{ vendorAccountId: string; grams: number }>;
}
/** Next pack (proofs, QR cards, batch stock, shop orders), admin API only.
 *  available=false when the migration cannot be read yet, like coins. */
export interface CollectionPhoto {
  id: string; collectionId: string; contentType: string; sizeBytes: number;
  caption: string | null; uploadedBy: string; createdAt: string;
}
export interface VendorQrCard {
  vendorAccountId: string; token: string; issuedAt: string; revokedAt: string | null;
}
export interface BatchOutput {
  batchId: string; productSlug: string; plannedQty: number; readyQty: number;
  damagedQty: number; appliedQty: number; note: string | null; updatedAt: string;
}
export interface StockMovement {
  id: string; productSlug: string; delta: number; reason: string;
  batchId: string | null; shopOrderId: string | null;
  stockBefore: number; stockAfter: number; createdBy: string; createdAt: string;
}
export interface ShopOrderItem {
  productSlug: string; productName: string; unitPriceInr: number; quantity: number;
}
export interface ShopOrder {
  id: string; reference: string; fullName: string; businessName: string;
  businessType: string; phone: string; email: string | null; area: string;
  notes: string | null; status: string; totalInr: number;
  stockDecrementedAt: string | null; stockRestoredAt: string | null;
  createdAt: string; updatedAt: string; items: ShopOrderItem[];
  adminNote: string | null; followUpDate: string | null;
}
export interface TeaRXNextPackData {
  available: boolean;
  /** Current store catalogue stock, read with the pack (null = untracked). */
  products: Array<{ slug: string; name: string; price: number; stockCount: number | null; inStock: boolean }>;
  photos: CollectionPhoto[];
  qrCards: VendorQrCard[];
  batchPublic: Array<{ batchId: string; publicToken: string; publicEnabled: boolean }>;
  batchOutputs: BatchOutput[];
  stockMovements: StockMovement[];
  shopOrders: ShopOrder[];
  /** Real collected kg/g grams per vendor account, from every collection. */
  vendorGrams: Array<{ vendorAccountId: string; grams: number; collectedCount: number }>;
  emailAlerts: Array<{ id: string; vendorAccountId: string; kind: string; status: string; attempts: number; createdAt: string; sentAt: string | null }>;
}
export interface VendorSubmissions {
  signups: VendorSignup[]; collections: CollectionRequest[]; retailers: RetailerEnquiry[];
  accounts: VendorAccount[]; payouts: VendorPayout[];
  batches: ProductionBatch[]; audit: VendorAuditEntry[];
  coins: TeaRXCoinsData;
  nextPack: TeaRXNextPackData;
  counts: {
    signups: number; collections: number; retailers: number; accounts: number;
    payouts: number; batches: number; audit: number;
  };
}
