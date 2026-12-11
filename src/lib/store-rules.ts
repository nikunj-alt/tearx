import type { CartItem, PaymentMethod } from "./types";

/**
 * Pure store rules (Phase 2): shipping, payment toggles and stock counts.
 * One shared implementation for the checkout UI, the server checkout route,
 * admin content validation and tests, so the total a customer sees is the
 * total the server charges. No I/O, no runtime imports.
 *
 * Rule values live as strings in `site_content` (see site-content.ts):
 *   cod_enabled / card_enabled            "true" | "false"
 *   shipping_fee_inr                      whole INR, 0 = free shipping
 *   free_shipping_threshold_inr           whole INR, 0 = no threshold
 *   low_stock_threshold                   whole units (admin UI only)
 */

export const MAX_SHIPPING_FEE_INR = 10_000;
export const MAX_FREE_SHIPPING_THRESHOLD_INR = 1_000_000;
export const MAX_LOW_STOCK_THRESHOLD = 10_000;
export const MAX_STOCK_COUNT = 1_000_000;

export interface StoreRules {
  codEnabled: boolean;
  cardEnabled: boolean;
  shippingFeeInr: number;
  freeShippingThresholdInr: number;
  lowStockThreshold: number;
}

const RULE_INT_BOUNDS: Record<string, { max: number; label: string; fallback: number }> = {
  shipping_fee_inr: { max: MAX_SHIPPING_FEE_INR, label: "Shipping fee", fallback: 0 },
  free_shipping_threshold_inr: {
    max: MAX_FREE_SHIPPING_THRESHOLD_INR,
    label: "Free-shipping threshold",
    fallback: 0,
  },
  low_stock_threshold: { max: MAX_LOW_STOCK_THRESHOLD, label: "Low-stock threshold", fallback: 5 },
};

const RULE_BOOL_LABELS: Record<string, string> = {
  cod_enabled: "COD toggle",
  card_enabled: "Card toggle",
};

/** Strict stored-integer parse: digits only, within bounds, else fallback.
 *  A hand-edited/corrupt row can never produce a negative or absurd fee. */
function ruleInt(value: string | undefined, max: number, fallback: number): number {
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return fallback;
  const n = Number(value.trim());
  return Number.isSafeInteger(n) && n <= max ? n : fallback;
}

/** Site content (defaults already merged) -> typed rules. Toggles are on
 *  only for the exact string "true", matching the original COD check. */
export function storeRulesFromContent(
  content: Record<string, string | undefined>,
): StoreRules {
  return {
    codEnabled: content.cod_enabled === "true",
    cardEnabled: content.card_enabled === "true",
    shippingFeeInr: ruleInt(content.shipping_fee_inr, MAX_SHIPPING_FEE_INR, 0),
    freeShippingThresholdInr: ruleInt(
      content.free_shipping_threshold_inr,
      MAX_FREE_SHIPPING_THRESHOLD_INR,
      0,
    ),
    lowStockThreshold: ruleInt(content.low_stock_threshold, MAX_LOW_STOCK_THRESHOLD, 5),
  };
}

/**
 * Validate + canonicalize one rule value for the admin content save.
 * Returns null when `key` is not a rule key (caller applies its generic
 * rules), otherwise the value to store or an admin-facing error. Money and
 * thresholds are whole numbers: prices are whole INR, so paise in a shipping
 * fee would only create totals the UI rounds away.
 */
export function normalizeRuleContentValue(
  key: string,
  value: string,
): { value: string } | { error: string } | null {
  if (key in RULE_BOOL_LABELS) {
    return value === "true" || value === "false"
      ? { value }
      : { error: `${RULE_BOOL_LABELS[key]} must be true or false.` };
  }
  const bound = RULE_INT_BOUNDS[key];
  if (!bound) return null;
  if (!/^\d+$/.test(value)) {
    return { error: `${bound.label} must be a whole number between 0 and ${bound.max}.` };
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n > bound.max) {
    return { error: `${bound.label} must be a whole number between 0 and ${bound.max}.` };
  }
  return { value: String(n) }; // canonical: "007" -> "7"
}

// --- Shipping / totals -------------------------------------------------------

/** Shipping charged for a merchandise subtotal. Fee 0 is always free (the
 *  shipped default); threshold 0 means no threshold, so a set fee always
 *  applies; otherwise shipping is free at or above the threshold. */
export function shippingFeeFor(merchandiseSubtotal: number, rules: StoreRules): number {
  if (!Number.isFinite(merchandiseSubtotal) || merchandiseSubtotal <= 0) return 0;
  if (rules.shippingFeeInr <= 0) return 0;
  if (
    rules.freeShippingThresholdInr > 0 &&
    merchandiseSubtotal >= rules.freeShippingThresholdInr
  ) {
    return 0;
  }
  return rules.shippingFeeInr;
}

export interface OrderTotals {
  merchandiseSubtotal: number;
  shippingFee: number;
  /** Total charged. This is what `ecobrew_orders.subtotal` stores: every
   *  existing reader (admin revenue/totals, my-orders, confirmation, email)
   *  already treats that column as the order total. The breakdown rides in
   *  the customer JSON so old and new orders read consistently. */
  total: number;
}

export function orderTotals(merchandiseSubtotal: number, rules: StoreRules): OrderTotals {
  const merch = Math.round(merchandiseSubtotal * 100) / 100;
  const shippingFee = shippingFeeFor(merch, rules);
  return {
    merchandiseSubtotal: merch,
    shippingFee,
    total: Math.round((merch + shippingFee) * 100) / 100,
  };
}

/** Breakdown recorded in an order's customer JSON, sanitized for display.
 *  Legacy orders (no breakdown) yield {} — their total was merchandise-only. */
export function orderBreakdown(customer: unknown): {
  merchandiseSubtotal?: number;
  shippingFee?: number;
} {
  if (!customer || typeof customer !== "object") return {};
  const c = customer as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
  const merchandiseSubtotal = num(c.merchandiseSubtotal);
  const shippingFee = num(c.shippingFee);
  return {
    ...(merchandiseSubtotal !== undefined ? { merchandiseSubtotal } : {}),
    ...(shippingFee !== undefined ? { shippingFee } : {}),
  };
}

// --- Payment toggles ---------------------------------------------------------

export function paymentMethodEnabled(method: PaymentMethod, rules: StoreRules): boolean {
  return method === "cod" ? rules.codEnabled : rules.cardEnabled;
}

/** Enabled methods in display order (COD first, the store default). */
export function availablePaymentMethods(rules: StoreRules): PaymentMethod[] {
  return (["cod", "card"] as const).filter((m) => paymentMethodEnabled(m, rules));
}

/** The method checkout should actually use: the customer's choice when it is
 *  still enabled, else the other enabled method, else null (both off — a
 *  legitimate store-closed state the UI must say out loud). */
export function resolvePaymentMethod(
  chosen: PaymentMethod,
  rules: StoreRules,
): PaymentMethod | null {
  if (paymentMethodEnabled(chosen, rules)) return chosen;
  return availablePaymentMethods(rules)[0] ?? null;
}

// --- Stock counts ------------------------------------------------------------

/** Stored stock_count -> number | null. Null (or anything malformed) means
 *  untracked: the in_stock flag alone decides, exactly as before counts. */
export function sanitizeStockCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Effective availability: a tracked count of 0 is out even if the flag was
 *  left on; the flag can still pause a tracked product that has units. */
export function effectiveInStock(inStockFlag: boolean, stockCount: number | null): boolean {
  return inStockFlag && (stockCount === null || stockCount > 0);
}

export interface StockShortage {
  slug: string;
  qty: number;
  available: number;
}

/** First cart line that asks for more than a tracked count holds, else null.
 *  Untracked (null) and unknown slugs never shortage here — unknown/out of
 *  stock are the caller's separate checks. The database RPC re-checks under
 *  row locks; this is the friendly pre-check. */
export function findStockShortage(
  items: CartItem[],
  stockBySlug: ReadonlyMap<string, number | null>,
): StockShortage | null {
  for (const item of items) {
    const count = stockBySlug.get(item.slug);
    if (count !== null && count !== undefined && item.qty > count) {
      return { slug: item.slug, qty: item.qty, available: count };
    }
  }
  return null;
}
