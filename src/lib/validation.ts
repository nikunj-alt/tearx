import type {
  CartItem, Category, CollectionActualUnit, CollectionPriority, CollectionStatus,
  CustomerDetails, OrderStatus, ProductionBatchStatus, RetailerStatus,
  VendorApprovalStatus, VendorSignupStatus,
} from "./types";
import { MAX_STOCK_COUNT } from "./store-rules.ts";

/** Pure validation helpers shared by API routes, the client, and tests. */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_CART_TOTAL_QTY = 100;
export const MAX_CART_SUBTOTAL_INR = 1_000_000;
export const PRODUCT_CATEGORIES: readonly Category[] = [
  "pen-stands",
  "stationery",
  "furniture",
  "decor",
];
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: unknown): email is string {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    EMAIL_RE.test(email.trim())
  );
}

export function isValidPassword(password: unknown): password is string {
  return (
    typeof password === "string" &&
    password.length >= MIN_PASSWORD_LENGTH &&
    password.length <= MAX_PASSWORD_LENGTH
  );
}

export function isValidPincode(pincode: unknown): pincode is string {
  return typeof pincode === "string" && /^[1-9][0-9]{5}$/.test(pincode.trim());
}

export function isValidPhone(phone: unknown): phone is string {
  if (typeof phone !== "string") return false;
  const digits = phone.replace(/[\s()-]/g, "");
  return /^(\+91)?[6-9][0-9]{9}$/.test(digits);
}

/** Merge duplicate slugs, validating each line and the aggregate quantity. */
export function mergeCartItems(raw: unknown): CartItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) return null;
  const bySlug = new Map<string, number>();
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const { slug, qty } = item as { slug?: unknown; qty?: unknown };
    if (typeof slug !== "string" || !SLUG_RE.test(slug)) return null;
    if (!Number.isInteger(qty) || (qty as number) <= 0) return null;
    bySlug.set(slug, (bySlug.get(slug) ?? 0) + (qty as number));
  }
  const items = [...bySlug.entries()].map(([slug, qty]) => ({ slug, qty }));
  const totalQty = items.reduce((sum, i) => sum + i.qty, 0);
  if (totalQty > MAX_CART_TOTAL_QTY) return null;
  return items;
}

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

/** Validate + normalize checkout customer details; null when invalid. */
export function validateCustomer(
  raw: Partial<CustomerDetails> | null | undefined,
): CustomerDetails | null {
  if (!raw || typeof raw !== "object") return null;
  const name = cleanString(raw.name, 120);
  const email = cleanString(raw.email, 254);
  const phone = cleanString(raw.phone, 20);
  const address = cleanString(raw.address, 500);
  const city = cleanString(raw.city, 100);
  const state = cleanString(raw.state, 100);
  const pincode = cleanString(raw.pincode, 6);
  if (!name || !email || !phone || !address || !city || !state || !pincode) {
    return null;
  }
  if (!isValidEmail(email) || !isValidPhone(phone) || !isValidPincode(pincode)) {
    return null;
  }
  return { name, email: email.toLowerCase(), phone, address, city, state, pincode };
}

export interface ValidatedProduct {
  slug: string;
  name: string;
  category: Category;
  price: number;
  shortDescription: string;
  description: string;
  image: string;
  impact: string;
  inStock: boolean;
  /** undefined = not supplied (leave the stored count); null = untracked. */
  stockCount: number | null | undefined;
  featured: boolean;
  related: string[];
}

/**
 * Image references may be a site-relative path or an https URL on the
 * Supabase storage host (admin uploads). Anything else (javascript:, data:,
 * protocol-relative, other hosts) is rejected.
 */
export function isValidProductImage(image: unknown): image is string {
  if (typeof image !== "string") return false;
  const value = image.trim();
  if (!value || value.length > 2048) return false;
  if (/^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@%/]+$/.test(value)) {
    return !value.includes("..");
  }
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.endsWith(".supabase.co") &&
      url.pathname.startsWith("/storage/v1/object/public/product-images/")
    );
  } catch {
    return false;
  }
}

/** Validate an admin product upsert payload; returns an error string or the product. */
export function validateProductInput(
  raw: Record<string, unknown>,
): { product: ValidatedProduct } | { error: string } {
  const slug =
    typeof raw.slug === "string"
      ? raw.slug.trim().toLowerCase().replace(/\s+/g, "-")
      : "";
  if (!SLUG_RE.test(slug) || slug.length > 80) {
    return { error: "Slug must be lowercase letters, numbers and single hyphens." };
  }
  const name = cleanString(raw.name, 200);
  if (!name) return { error: "Product name is required (max 200 chars)." };
  if (!PRODUCT_CATEGORIES.includes(raw.category as Category)) {
    return { error: `Category must be one of: ${PRODUCT_CATEGORIES.join(", ")}.` };
  }
  const price = typeof raw.price === "number" ? raw.price : Number(raw.price);
  if (!Number.isFinite(price) || price <= 0 || price > MAX_CART_SUBTOTAL_INR) {
    return { error: "Price must be a finite number greater than 0." };
  }
  const relatedRaw = raw.related ?? [];
  // Normalize exactly like the product slug (trim, lowercase, spaces to
  // hyphens) so "Leaf-Notebook" from the admin form is not rejected for
  // casing alone; anything still malformed after that is an error.
  const related = Array.isArray(relatedRaw)
    ? relatedRaw.map((r) =>
        typeof r === "string" ? r.trim().toLowerCase().replace(/\s+/g, "-") : r,
      )
    : relatedRaw;
  if (
    !Array.isArray(related) ||
    related.length > 20 ||
    !related.every((r) => typeof r === "string" && SLUG_RE.test(r) && r !== slug)
  ) {
    return { error: "Related products must be an array of valid product slugs." };
  }
  const image = typeof raw.image === "string" ? raw.image.trim() : "";
  if (image && !isValidProductImage(image)) {
    return { error: "Image must be a site path or an uploaded product-image URL." };
  }
  const text = (value: unknown, max: number): string | null =>
    value === undefined || value === null
      ? ""
      : typeof value === "string" && value.length <= max
        ? value
        : null;
  const shortDescription = text(raw.shortDescription, 500);
  const description = text(raw.description, 5000);
  const impact = text(raw.impact, 500);
  if (shortDescription === null || description === null || impact === null) {
    return { error: "Product text fields are too long." };
  }
  // Stock count: absent = not supplied (an old payload must not wipe a
  // tracked count); null/empty admin field = untracked; anything else must
  // be a whole unit count.
  const stockRaw = raw.stockCount;
  let stockCount: number | null | undefined = stockRaw === undefined ? undefined : null;
  if (stockRaw !== undefined && stockRaw !== null && stockRaw !== "") {
    const n = typeof stockRaw === "string" && /^\d+$/.test(stockRaw.trim())
      ? Number(stockRaw.trim())
      : stockRaw;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > MAX_STOCK_COUNT) {
      return { error: `Stock count must be a whole number between 0 and ${MAX_STOCK_COUNT}, or empty for untracked.` };
    }
    stockCount = n;
  }
  return {
    product: {
      slug,
      name,
      category: raw.category as Category,
      price: Math.round(price * 100) / 100,
      shortDescription,
      description,
      image,
      impact,
      // Tracked stock is the source of truth on save: 0 is out, units are in.
      inStock: typeof stockCount === "number" ? stockCount > 0 : raw.inStock !== false,
      stockCount,
      featured: raw.featured === true,
      related: [...new Set(related as string[])],
    },
  };
}

export type SniffedImage = { contentType: string; extension: string };

/** Identify an image by magic bytes; SVG and everything else return null. */
export function sniffImageType(bytes: Uint8Array): SniffedImage | null {
  const startsWith = (sig: number[], offset = 0) =>
    sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", extension: "png" };
  }
  if (startsWith([0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (
    startsWith([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWith([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return { contentType: "image/gif", extension: "gif" };
  }
  if (
    startsWith([0x52, 0x49, 0x46, 0x46]) &&
    startsWith([0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ORDER_STATUSES: readonly OrderStatus[] = [
  "pending",
  "approved",
  "in_transit",
  "delivered",
  "cancelled",
];

/** Stored status -> known OrderStatus; unknown/legacy/blank values read as
 *  "pending" instead of leaking an unrenderable status into the UI. */
export function sanitizeOrderStatus(value: unknown): OrderStatus {
  return ORDER_STATUSES.includes(value as OrderStatus)
    ? (value as OrderStatus)
    : "pending";
}

/** Stored order items -> only well-formed { slug, qty } lines. A corrupt or
 *  hand-edited JSON row must not crash order lists or totals. */
export function sanitizeOrderItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];
  const items: CartItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { slug, qty } = item as { slug?: unknown; qty?: unknown };
    if (typeof slug !== "string" || !slug.trim()) continue;
    if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0) continue;
    items.push({ slug: slug.trim(), qty });
  }
  return items;
}

/**
 * Parse an admin delivery-date input. Empty string / null / undefined mean
 * "clear the date"; a non-empty unparseable value is an error the caller
 * turns into a 400 (new Date(bad).toISOString() throws, which used to
 * surface as a 500).
 */
export function parseDeliveryDate(
  value: unknown,
): { date: string | null } | { error: string } {
  if (value === null || value === undefined) return { date: null };
  if (typeof value !== "string") return { error: "Invalid date." };
  const trimmed = value.trim();
  if (!trimmed) return { date: null };
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return { error: "Invalid date." };
  return { date: parsed.toISOString() };
}

/**
 * Status after a delivery-date change: setting a date only advances an
 * order that is still pending/approved to in_transit. It never reopens a
 * delivered or cancelled order, and clearing the date never moves status.
 */
export function statusAfterDeliveryDate(
  current: OrderStatus,
  date: string | null,
): OrderStatus {
  if (date && (current === "pending" || current === "approved")) {
    return "in_transit";
  }
  return current;
}

export const VENDOR_APPROVAL_STATUSES: readonly VendorApprovalStatus[] = [
  "pending",
  "approved",
  "rejected",
];
export const COLLECTION_STATUSES: readonly CollectionStatus[] = [
  "new",
  "scheduled",
  "collected",
  "closed",
];
export const isVendorApprovalStatus = (v: unknown): v is VendorApprovalStatus =>
  VENDOR_APPROVAL_STATUSES.includes(v as VendorApprovalStatus);
export const isCollectionStatus = (v: unknown): v is CollectionStatus =>
  COLLECTION_STATUSES.includes(v as CollectionStatus);

/** Anti-typo ceiling for one admin-entered vendor payout record (INR). */
export const MAX_VENDOR_PAYOUT_INR = 1_000_000;
export const MAX_PAYOUT_PERIOD_LENGTH = 80;
export const MAX_PAYOUT_NOTE_LENGTH = 500;

/**
 * Validate an admin payout entry: a real, already-paid amount (positive,
 * at most two decimals, capped), an exact YYYY-MM-DD calendar date, and
 * optional bounded period/note text (blank means null). This records a
 * payment only — it never derives an amount from sales or any formula.
 */
export function parseVendorPayoutInput(body: Record<string, unknown>):
  | { value: { amount: number; payoutDate: string; period: string | null; note: string | null } }
  | { error: string } {
  const raw = typeof body.amount === "string" ? body.amount.trim() : body.amount;
  const amount = typeof raw === "string" && /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : raw;
  if (
    typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 ||
    amount > MAX_VENDOR_PAYOUT_INR || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6
  ) {
    return { error: `Amount must be more than ₹0 and at most ₹${MAX_VENDOR_PAYOUT_INR.toLocaleString("en-IN")}, with at most two decimals.` };
  }
  const date = typeof body.payoutDate === "string" ? body.payoutDate.trim() : "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return { error: "Payout date must be a valid date (YYYY-MM-DD)." };
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 || year > 2100 || parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day
  ) {
    return { error: "Payout date must be a valid date (YYYY-MM-DD)." };
  }
  const text = (v: unknown, max: number, label: string): { value: string | null } | { error: string } => {
    if (v === null || v === undefined) return { value: null as string | null };
    if (typeof v !== "string") return { error: `${label} must be text.` };
    const trimmed = v.trim();
    if (trimmed.length > max) return { error: `${label} must be ${max} characters or fewer.` };
    return { value: trimmed || null };
  };
  const period = text(body.period, MAX_PAYOUT_PERIOD_LENGTH, "Period");
  if ("error" in period) return period;
  const note = text(body.note, MAX_PAYOUT_NOTE_LENGTH, "Note");
  if ("error" in note) return note;
  return { value: { amount: Math.round(amount * 100) / 100, payoutDate: date, period: period.value, note: note.value } };
}

/* ------------------------------------------------------------------ */
/* TeaRX vendor operations (admin notes, routing, batches, bulk).    */
/* Pure parsers: every field is allowlist/bounds checked here before  */
/* the admin route touches the database. Blank text/dates mean null.  */
/* ------------------------------------------------------------------ */

export const VENDOR_SIGNUP_STATUSES: readonly VendorSignupStatus[] = [
  "new", "contacted", "active", "paused", "closed",
];
export const RETAILER_STATUSES: readonly RetailerStatus[] = [
  "new", "contacted", "stocking", "closed",
];
export const COLLECTION_PRIORITIES: readonly CollectionPriority[] = [
  "low", "normal", "high", "urgent",
];
export const COLLECTION_ACTUAL_UNITS: readonly CollectionActualUnit[] = [
  "kg", "g", "bag", "bucket",
];
export const PRODUCTION_BATCH_STATUSES: readonly ProductionBatchStatus[] = [
  "planned", "in_production", "drying", "ready", "closed",
];
export const isVendorSignupStatus = (v: unknown): v is VendorSignupStatus =>
  VENDOR_SIGNUP_STATUSES.includes(v as VendorSignupStatus);
export const isRetailerStatus = (v: unknown): v is RetailerStatus =>
  RETAILER_STATUSES.includes(v as RetailerStatus);
export const isCollectionPriority = (v: unknown): v is CollectionPriority =>
  COLLECTION_PRIORITIES.includes(v as CollectionPriority);
export const isCollectionActualUnit = (v: unknown): v is CollectionActualUnit =>
  COLLECTION_ACTUAL_UNITS.includes(v as CollectionActualUnit);
export const isProductionBatchStatus = (v: unknown): v is ProductionBatchStatus =>
  PRODUCTION_BATCH_STATUSES.includes(v as ProductionBatchStatus);

export const MAX_ADMIN_NOTE_LENGTH = 1000;
export const MAX_CONDITION_NOTE_LENGTH = 600;
export const MAX_BATCH_NOTE_LENGTH = 600;
export const MAX_ROUTING_TEXT_LENGTH = 80;
export const MAX_ACTUAL_QUANTITY = 100000;
export const MAX_BULK_COLLECTIONS = 100;

type Parsed<T> = { value: T } | { error: string };

/** Optional bounded text: null/undefined/blank clear the field. */
function optionalText(v: unknown, max: number, label: string): Parsed<string | null> {
  if (v === null || v === undefined) return { value: null };
  if (typeof v !== "string") return { error: `${label} must be text.` };
  const trimmed = v.trim();
  if (trimmed.length > max) return { error: `${label} must be ${max} characters or fewer.` };
  return { value: trimmed || null };
}

/** Optional exact YYYY-MM-DD calendar date (2026-02-30 is an error, never
 *  rolled over); null/undefined/blank clear the field. */
export function parseOptionalCalendarDate(v: unknown, label: string): Parsed<string | null> {
  if (v === null || v === undefined) return { value: null };
  if (typeof v !== "string") return { error: `${label} must be a valid date (YYYY-MM-DD).` };
  const date = v.trim();
  if (!date) return { value: null };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return { error: `${label} must be a valid date (YYYY-MM-DD).` };
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 || year > 2100 || parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day
  ) {
    return { error: `${label} must be a valid date (YYYY-MM-DD).` };
  }
  return { value: date };
}

function requiredCalendarDate(v: unknown, label: string): Parsed<string> {
  const date = parseOptionalCalendarDate(v, label);
  if ("error" in date) return date;
  return date.value ? { value: date.value } : { error: `${label} must be a valid date (YYYY-MM-DD).` };
}

function uuidField(v: unknown, label: string): Parsed<string> {
  return typeof v === "string" && UUID_RE.test(v)
    ? { value: v }
    : { error: `Invalid ${label}.` };
}

function adminMeta(body: Record<string, unknown>):
  Parsed<{ adminNote: string | null; followUpDate: string | null }> {
  const note = optionalText(body.adminNote, MAX_ADMIN_NOTE_LENGTH, "Admin note");
  if ("error" in note) return note;
  const followUp = parseOptionalCalendarDate(body.followUpDate, "Follow-up date");
  if ("error" in followUp) return followUp;
  return { value: { adminNote: note.value, followUpDate: followUp.value } };
}

export interface VendorEntityControl {
  kind: "signup" | "retailer"; id: string;
  status: VendorSignupStatus | RetailerStatus;
  adminNote: string | null; followUpDate: string | null;
}

/** Signup/retailer status + private admin note/follow-up, as one full
 *  update. The status must belong to that kind's own allowlist. */
export function parseVendorEntityControlInput(
  body: Record<string, unknown>,
): Parsed<VendorEntityControl> {
  if (body.kind !== "signup" && body.kind !== "retailer") {
    return { error: "Kind must be signup or retailer." };
  }
  const id = uuidField(body.id, body.kind === "signup" ? "vendor signup" : "retailer enquiry");
  if ("error" in id) return id;
  const status = body.kind === "signup"
    ? (isVendorSignupStatus(body.status) ? body.status : null)
    : (isRetailerStatus(body.status) ? body.status : null);
  if (!status) {
    return { error: body.kind === "signup"
      ? "Signup status must be new, contacted, active, paused or closed."
      : "Retailer status must be new, contacted, stocking or closed." };
  }
  const meta = adminMeta(body);
  if ("error" in meta) return meta;
  return { value: { kind: body.kind, id: id.value, status, ...meta.value } };
}

/** Private admin note/follow-up for a vendor portal account. */
export function parseVendorAccountNoteInput(body: Record<string, unknown>):
  Parsed<{ accountId: string; adminNote: string | null; followUpDate: string | null }> {
  const accountId = uuidField(body.accountId, "vendor account");
  if ("error" in accountId) return accountId;
  const meta = adminMeta(body);
  if ("error" in meta) return meta;
  return { value: { accountId: accountId.value, ...meta.value } };
}

export interface CollectionRoute {
  collectionId: string; status: CollectionStatus;
  plannedDate: string | null; plannedTime: string | null;
  assignee: string | null; routeLabel: string | null; priority: CollectionPriority;
  adminNote: string | null; conditionNote: string | null;
  actualQuantity: number | null; actualUnit: CollectionActualUnit | null;
  collectedDate: string | null; batchId: string | null;
}

/**
 * One collection's full admin update: status, plan, private routing and
 * outcome. Actual quantity/unit are both set or both null (quantity
 * positive, capped, at most three decimals for numeric(12,3)), and a
 * production batch can only be assigned once the collection is collected.
 */
export function parseCollectionRouteInput(
  body: Record<string, unknown>,
): Parsed<CollectionRoute> {
  const collectionId = uuidField(body.collectionId, "collection request");
  if ("error" in collectionId) return collectionId;
  if (!isCollectionStatus(body.status)) {
    return { error: "Collection status must be new, scheduled, collected or closed." };
  }
  if (!isCollectionPriority(body.priority)) {
    return { error: "Priority must be low, normal, high or urgent." };
  }
  const plannedDate = parseOptionalCalendarDate(body.plannedDate, "Planned date");
  if ("error" in plannedDate) return plannedDate;
  const collectedDate = parseOptionalCalendarDate(body.collectedDate, "Collected date");
  if ("error" in collectedDate) return collectedDate;
  const plannedTime = optionalText(body.plannedTime, MAX_ROUTING_TEXT_LENGTH, "Planned time");
  if ("error" in plannedTime) return plannedTime;
  const assignee = optionalText(body.assignee, MAX_ROUTING_TEXT_LENGTH, "Assignee");
  if ("error" in assignee) return assignee;
  const routeLabel = optionalText(body.routeLabel, MAX_ROUTING_TEXT_LENGTH, "Route");
  if ("error" in routeLabel) return routeLabel;
  const adminNote = optionalText(body.adminNote, MAX_ADMIN_NOTE_LENGTH, "Admin note");
  if ("error" in adminNote) return adminNote;
  const conditionNote = optionalText(body.conditionNote, MAX_CONDITION_NOTE_LENGTH, "Condition note");
  if ("error" in conditionNote) return conditionNote;

  const rawQty = typeof body.actualQuantity === "string"
    ? body.actualQuantity.trim() : body.actualQuantity;
  let actualQuantity: number | null = null;
  if (rawQty !== null && rawQty !== undefined && rawQty !== "") {
    const qty = typeof rawQty === "string" && /^\d+(\.\d{1,3})?$/.test(rawQty)
      ? Number(rawQty) : rawQty;
    if (
      typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 ||
      qty > MAX_ACTUAL_QUANTITY || Math.abs(Math.round(qty * 1000) - qty * 1000) > 1e-6
    ) {
      return { error: `Actual quantity must be more than 0 and at most ${MAX_ACTUAL_QUANTITY}, with at most three decimals.` };
    }
    actualQuantity = Math.round(qty * 1000) / 1000;
  }
  const rawUnit = typeof body.actualUnit === "string" ? body.actualUnit.trim() : body.actualUnit;
  let actualUnit: CollectionActualUnit | null = null;
  if (rawUnit !== null && rawUnit !== undefined && rawUnit !== "") {
    if (!isCollectionActualUnit(rawUnit)) {
      return { error: "Actual unit must be kg, g, bag or bucket." };
    }
    actualUnit = rawUnit;
  }
  if ((actualQuantity === null) !== (actualUnit === null)) {
    return { error: "Actual quantity and unit must be set together." };
  }

  const rawBatch = typeof body.batchId === "string" ? body.batchId.trim() : body.batchId;
  let batchId: string | null = null;
  if (rawBatch !== null && rawBatch !== undefined && rawBatch !== "") {
    const batch = uuidField(rawBatch, "production batch");
    if ("error" in batch) return batch;
    batchId = batch.value;
  }
  if (batchId && body.status !== "collected") {
    return { error: "A production batch can only be assigned to a collected collection." };
  }
  return { value: {
    collectionId: collectionId.value, status: body.status,
    plannedDate: plannedDate.value, plannedTime: plannedTime.value,
    assignee: assignee.value, routeLabel: routeLabel.value, priority: body.priority,
    adminNote: adminNote.value, conditionNote: conditionNote.value,
    actualQuantity, actualUnit, collectedDate: collectedDate.value, batchId,
  } };
}

export interface CollectionBulkFields {
  status?: CollectionStatus; plannedDate?: string | null; plannedTime?: string | null;
  assignee?: string | null; routeLabel?: string | null; priority?: CollectionPriority;
}

/**
 * Bulk collection update: 1–100 unique ids and at least one field. Only
 * keys actually provided come back in `fields` (a provided null/blank
 * date or text clears that field), so the route never touches the rest.
 */
export function parseCollectionBulkInput(body: Record<string, unknown>):
  Parsed<{ ids: string[]; fields: CollectionBulkFields }> {
  if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > MAX_BULK_COLLECTIONS) {
    return { error: `Select between 1 and ${MAX_BULK_COLLECTIONS} collection requests.` };
  }
  if (!body.ids.every((id) => typeof id === "string" && UUID_RE.test(id))) {
    return { error: "Invalid collection request." };
  }
  const ids = body.ids as string[];
  if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) {
    return { error: "Collection requests must not repeat." };
  }
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
  const fields: CollectionBulkFields = {};
  if (has("status")) {
    if (!isCollectionStatus(body.status)) {
      return { error: "Collection status must be new, scheduled, collected or closed." };
    }
    fields.status = body.status;
  }
  if (has("plannedDate")) {
    const date = parseOptionalCalendarDate(body.plannedDate, "Planned date");
    if ("error" in date) return date;
    fields.plannedDate = date.value;
  }
  if (has("plannedTime")) {
    const text = optionalText(body.plannedTime, MAX_ROUTING_TEXT_LENGTH, "Planned time");
    if ("error" in text) return text;
    fields.plannedTime = text.value;
  }
  if (has("assignee")) {
    const text = optionalText(body.assignee, MAX_ROUTING_TEXT_LENGTH, "Assignee");
    if ("error" in text) return text;
    fields.assignee = text.value;
  }
  if (has("routeLabel")) {
    const text = optionalText(body.routeLabel, MAX_ROUTING_TEXT_LENGTH, "Route");
    if ("error" in text) return text;
    fields.routeLabel = text.value;
  }
  if (has("priority")) {
    if (!isCollectionPriority(body.priority)) {
      return { error: "Priority must be low, normal, high or urgent." };
    }
    fields.priority = body.priority;
  }
  if (Object.keys(fields).length === 0) {
    return { error: "Choose at least one field to update." };
  }
  return { value: { ids, fields } };
}

/** Production batch create/update fields: short unique code, exact date,
 *  allowlisted status, optional bounded note. */
export function parseProductionBatchInput(body: Record<string, unknown>):
  Parsed<{ code: string; batchDate: string; status: ProductionBatchStatus; note: string | null }> {
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (code.length < 2 || code.length > 40) {
    return { error: "Batch code must be between 2 and 40 characters." };
  }
  const batchDate = requiredCalendarDate(body.batchDate, "Batch date");
  if ("error" in batchDate) return batchDate;
  if (!isProductionBatchStatus(body.status)) {
    return { error: "Batch status must be planned, in_production, drying, ready or closed." };
  }
  const note = optionalText(body.note, MAX_BATCH_NOTE_LENGTH, "Batch note");
  if ("error" in note) return note;
  return { value: { code, batchDate: batchDate.value, status: body.status, note: note.value } };
}
