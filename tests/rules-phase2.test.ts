import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  availablePaymentMethods,
  effectiveInStock,
  findStockShortage,
  normalizeRuleContentValue,
  orderBreakdown,
  orderTotals,
  paymentMethodEnabled,
  resolvePaymentMethod,
  sanitizeStockCount,
  shippingFeeFor,
  storeRulesFromContent,
  type StoreRules,
} from "../src/lib/store-rules.ts";
import { validateProductInput } from "../src/lib/validation.ts";
import { CONTENT_DEFAULTS } from "../src/lib/site-content.ts";

const rules = (patch: Partial<StoreRules> = {}): StoreRules => ({
  codEnabled: true,
  cardEnabled: true,
  shippingFeeInr: 0,
  freeShippingThresholdInr: 0,
  lowStockThreshold: 5,
  ...patch,
});

test("shipped defaults preserve today's store: both methods, free shipping", () => {
  const r = storeRulesFromContent(CONTENT_DEFAULTS);
  assert.deepEqual(r, rules());
  assert.deepEqual(orderTotals(125, r), {
    merchandiseSubtotal: 125,
    shippingFee: 0,
    total: 125,
  });
});

test("shipping fee: no threshold always applies, threshold frees at/above", () => {
  const flat = rules({ shippingFeeInr: 40 });
  assert.equal(shippingFeeFor(25, flat), 40);
  assert.equal(shippingFeeFor(100000, flat), 40); // 0 threshold = no threshold
  const threshold = rules({ shippingFeeInr: 40, freeShippingThresholdInr: 199 });
  assert.equal(shippingFeeFor(198, threshold), 40);
  assert.equal(shippingFeeFor(199, threshold), 0);
  assert.equal(shippingFeeFor(200, threshold), 0);
  assert.equal(shippingFeeFor(0, threshold), 0); // empty cart never charged
  assert.equal(shippingFeeFor(Number.NaN, threshold), 0);
  assert.deepEqual(orderTotals(100, threshold), {
    merchandiseSubtotal: 100,
    shippingFee: 40,
    total: 140,
  });
});

test("corrupt stored rules fall back instead of charging nonsense", () => {
  const r = storeRulesFromContent({
    cod_enabled: "yes",
    card_enabled: "true",
    shipping_fee_inr: "-50",
    free_shipping_threshold_inr: "10.5",
    low_stock_threshold: "99999999",
  });
  assert.equal(r.codEnabled, false); // only exact "true" is on
  assert.equal(r.shippingFeeInr, 0);
  assert.equal(r.freeShippingThresholdInr, 0);
  assert.equal(r.lowStockThreshold, 5);
});

test("payment toggles: both, either, neither", () => {
  assert.deepEqual(availablePaymentMethods(rules()), ["cod", "card"]);
  assert.equal(resolvePaymentMethod("card", rules()), "card");
  assert.equal(resolvePaymentMethod("cod", rules({ codEnabled: false })), "card");
  assert.equal(resolvePaymentMethod("card", rules({ cardEnabled: false })), "cod");
  const closed = rules({ codEnabled: false, cardEnabled: false });
  assert.deepEqual(availablePaymentMethods(closed), []);
  assert.equal(resolvePaymentMethod("cod", closed), null);
  assert.equal(paymentMethodEnabled("card", closed), false);
});

test("admin rule validation: bounds, whole numbers, canonical form", () => {
  assert.deepEqual(normalizeRuleContentValue("card_enabled", "false"), { value: "false" });
  assert.ok("error" in (normalizeRuleContentValue("card_enabled", "yes") ?? {}));
  assert.deepEqual(normalizeRuleContentValue("shipping_fee_inr", "007"), { value: "7" });
  assert.deepEqual(normalizeRuleContentValue("shipping_fee_inr", "0"), { value: "0" });
  for (const bad of ["-1", "10.5", "10001", "abc", ""]) {
    assert.ok("error" in (normalizeRuleContentValue("shipping_fee_inr", bad) ?? {}), bad);
  }
  assert.ok("error" in (normalizeRuleContentValue("free_shipping_threshold_inr", "1000001") ?? {}));
  assert.ok("error" in (normalizeRuleContentValue("low_stock_threshold", "10001") ?? {}));
  assert.equal(normalizeRuleContentValue("hero_title", "GROW"), null); // not a rule
});

test("stock counts: untracked, effective availability, shortages", () => {
  assert.equal(sanitizeStockCount(null), null);
  assert.equal(sanitizeStockCount(undefined), null);
  assert.equal(sanitizeStockCount(-1), null);
  assert.equal(sanitizeStockCount(2.5), null);
  assert.equal(sanitizeStockCount(0), 0);
  assert.equal(effectiveInStock(true, null), true);
  assert.equal(effectiveInStock(false, null), false);
  assert.equal(effectiveInStock(true, 0), false); // count 0 wins
  assert.equal(effectiveInStock(false, 9), false); // manual pause wins
  const stock = new Map<string, number | null>([
    ["a", 3],
    ["b", null],
  ]);
  assert.equal(findStockShortage([{ slug: "a", qty: 3 }, { slug: "b", qty: 99 }], stock), null);
  assert.deepEqual(findStockShortage([{ slug: "a", qty: 4 }], stock), {
    slug: "a",
    qty: 4,
    available: 3,
  });
});

test("product save stockCount: tracked syncs inStock, absent preserves", () => {
  const base = { slug: "leaf-pen-stand", name: "Leaf Pen Stand", category: "decor", price: 40 };
  const absent = validateProductInput(base);
  assert.ok("product" in absent && absent.product.stockCount === undefined);
  const untracked = validateProductInput({ ...base, stockCount: null, inStock: false });
  assert.ok("product" in untracked);
  assert.equal(untracked.product.stockCount, null);
  assert.equal(untracked.product.inStock, false);
  const zero = validateProductInput({ ...base, stockCount: 0, inStock: true });
  assert.ok("product" in zero && zero.product.inStock === false);
  const units = validateProductInput({ ...base, stockCount: 12, inStock: false });
  assert.ok("product" in units && units.product.inStock === true);
  for (const bad of [-1, 1.5, 1000001, "x", true]) {
    assert.ok("error" in validateProductInput({ ...base, stockCount: bad }), String(bad));
  }
});

test("order breakdown reads new orders and ignores legacy/corrupt JSON", () => {
  assert.deepEqual(orderBreakdown({ merchandiseSubtotal: 100, shippingFee: 40 }), {
    merchandiseSubtotal: 100,
    shippingFee: 40,
  });
  assert.deepEqual(orderBreakdown({ name: "legacy" }), {});
  assert.deepEqual(orderBreakdown({ shippingFee: -5 }), {});
  assert.deepEqual(orderBreakdown(null), {});
});

test("schema.sql and the Phase 2 migration stay in parity", () => {
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  const migration = readFileSync(
    new URL("../supabase/migrations/20261211030000_admin_phase2.sql", import.meta.url),
    "utf8",
  );
  for (const token of [
    "stock_count",
    "ecobrew_products_stock_count_nonneg",
    "tearx_stock_items",
    "tearx_decrement_stock",
    "tearx_restock_stock",
    "card_enabled",
    "shipping_fee_inr",
    "free_shipping_threshold_inr",
    "low_stock_threshold",
  ]) {
    assert.ok(migration.includes(token), `migration: ${token}`);
    assert.ok(schema.includes(token), `schema: ${token}`);
  }
  // Stock RPCs must never be browser-callable.
  assert.match(migration, /revoke all on function public\.tearx_decrement_stock\(jsonb\) from public, anon, authenticated;/);
  assert.match(migration, /grant execute on function public\.tearx_decrement_stock\(jsonb\) to service_role;/);
});
