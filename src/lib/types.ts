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
/** One admin-entered record of a payout that was actually made. There is
 *  no balance and no formula behind it. */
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
export interface VendorSubmissions {
  signups: VendorSignup[]; collections: CollectionRequest[]; retailers: RetailerEnquiry[];
  accounts: VendorAccount[]; payouts: VendorPayout[];
  batches: ProductionBatch[]; audit: VendorAuditEntry[];
  counts: {
    signups: number; collections: number; retailers: number; accounts: number;
    payouts: number; batches: number; audit: number;
  };
}
