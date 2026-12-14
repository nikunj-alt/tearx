import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import {
  encodeTokenWithSecret,
  decodeTokenWithSecret,
} from "../src/lib/auth/token.ts";
import {
  isValidEmail,
  isValidPassword,
  isValidPincode,
  isValidPhone,
  mergeCartItems,
  validateCustomer,
  validateProductInput,
  sniffImageType,
  parseDeliveryDate,
  sanitizeOrderItems,
  sanitizeOrderStatus,
  statusAfterDeliveryDate,
  isCollectionStatus,
  isVendorApprovalStatus,
  parseVendorPayoutInput,
  MAX_VENDOR_PAYOUT_INR,
} from "../src/lib/validation.ts";
import {
  CONTENT_DEFAULTS,
  LONG_CONTENT_KEYS,
  contentFieldLabel,
  mergeContent,
  normalizeContentValue,
} from "../src/lib/site-content.ts";

const SECRET = "test-secret-at-least-16-chars";

test("session token round-trips and expires", () => {
  const token = encodeTokenWithSecret({ sub: "abc" }, 60, SECRET);
  assert.equal(decodeTokenWithSecret(token, SECRET)?.sub, "abc");
  const expired = encodeTokenWithSecret({ sub: "abc" }, -10, SECRET);
  assert.equal(decodeTokenWithSecret(expired, SECRET), null);
});

test("session token without exp is rejected", () => {
  const body = Buffer.from(JSON.stringify({ sub: "abc" })).toString("base64url");
  const sig = createHmac("sha256", SECRET).update(body).digest("base64url");
  assert.equal(decodeTokenWithSecret(`${body}.${sig}`, SECRET), null);
});

test("session token with extra segments or bad signature is rejected", () => {
  const token = encodeTokenWithSecret({ sub: "abc" }, 60, SECRET);
  assert.equal(decodeTokenWithSecret(`${token}.extra`, SECRET), null);
  assert.equal(decodeTokenWithSecret(token, "wrong-secret-wrong-secret"), null);
  assert.equal(decodeTokenWithSecret("not-a-token", SECRET), null);
});

test("password and contact-field validation", () => {
  assert.equal(isValidPassword("short"), false);
  assert.equal(isValidPassword("long-enough-password"), true);
  assert.equal(isValidEmail("alice@example.com"), true);
  assert.equal(isValidEmail("alice@example"), false);
  assert.equal(isValidEmail("alice example.com"), false);
  assert.equal(isValidPincode("560001"), true);
  assert.equal(isValidPincode("060001"), false);
  assert.equal(isValidPincode("56001"), false);
  assert.equal(isValidPhone("+91 98765 43210"), true);
  assert.equal(isValidPhone("12345"), false);
});

test("cart items merge duplicates and cap aggregate quantity", () => {
  assert.deepEqual(
    mergeCartItems([
      { slug: "leaf-pen-stand", qty: 2 },
      { slug: "leaf-pen-stand", qty: 3 },
      { slug: "leaf-notebook", qty: 1 },
    ]),
    [
      { slug: "leaf-pen-stand", qty: 5 },
      { slug: "leaf-notebook", qty: 1 },
    ],
  );
  assert.equal(mergeCartItems([{ slug: "x", qty: 60 }, { slug: "x", qty: 60 }]), null);
  assert.equal(mergeCartItems([{ slug: "Bad Slug", qty: 1 }]), null);
  assert.equal(mergeCartItems([{ slug: "ok-slug", qty: 0 }]), null);
  assert.equal(mergeCartItems([]), null);
});

test("customer validation rejects bad email/pincode/phone", () => {
  const good = {
    name: "Alice",
    email: "Alice@Example.com",
    phone: "9876543210",
    address: "1 Green Way",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
  };
  assert.equal(validateCustomer(good)?.email, "alice@example.com");
  assert.equal(validateCustomer({ ...good, email: "nope" }), null);
  assert.equal(validateCustomer({ ...good, pincode: "123" }), null);
  assert.equal(validateCustomer({ ...good, phone: "123" }), null);
  assert.equal(validateCustomer({ ...good, name: "" }), null);
});

test("admin product validation", () => {
  const base = {
    slug: "leaf-pen-stand",
    name: "Leaf Pen Stand",
    category: "pen-stands",
    price: 499,
    image: "/products/leaf-pen-stand.jpg",
    related: ["leaf-notebook"],
  };
  assert.ok("product" in validateProductInput(base));
  assert.ok("error" in validateProductInput({ ...base, price: -1 }));
  assert.ok("error" in validateProductInput({ ...base, price: Number.NaN }));
  assert.ok("error" in validateProductInput({ ...base, category: "weapons" }));
  assert.ok("error" in validateProductInput({ ...base, slug: "Bad Slug!" }));
  assert.ok("error" in validateProductInput({ ...base, related: ["leaf-pen-stand"] }));
  assert.ok(
    "error" in validateProductInput({ ...base, image: "javascript:alert(1)" }),
  );
  assert.ok(
    "error" in validateProductInput({ ...base, image: "https://evil.example/x.png" }),
  );
});

test("image sniffing by magic bytes rejects SVG", () => {
  assert.equal(
    sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]))?.extension,
    "png",
  );
  assert.equal(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.extension, "jpg");
  const svg = new TextEncoder().encode("<svg onload=alert(1)></svg>");
  assert.equal(sniffImageType(svg), null);
});

test("schema.sql and migrations stay in parity for security objects", () => {
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  const migration = readFileSync(
    new URL("../supabase/migrations/20261210000000_security_fixes.sql", import.meta.url),
    "utf8",
  );
  for (const token of [
    "supabase_auth_id",
    "ecobrew_users_supabase_auth_id_key",
    "is_admin",
    "protect_tearx_role",
    "idempotency_key",
    "ecobrew_orders_user_idempotency_key",
    "ecobrew_rate_limits",
    "tearx_rate_limit_check",
    "tearx_rate_limit_record",
    "tearx_rate_limit_reset",
  ]) {
    assert.ok(schema.includes(token), `schema.sql missing ${token}`);
    assert.ok(migration.includes(token), `migration missing ${token}`);
  }
  assert.ok(schema.includes("role text not null default 'customer'"));
});

test("site content falls back to shipped defaults", () => {
  assert.deepEqual(mergeContent([]), { ...CONTENT_DEFAULTS });
  const merged = mergeContent([
    { key: "hero_title", value: "BREW" },
    { key: "hero_subtitle", value: "   " },
    { key: "not_a_key", value: "x" },
    { key: "cod_enabled", value: "false" },
  ]);
  assert.equal(merged.hero_title, "BREW");
  assert.equal(merged.hero_subtitle, CONTENT_DEFAULTS.hero_subtitle);
  assert.equal(merged.cod_enabled, "false");
  assert.ok(!("not_a_key" in merged));
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  assert.ok(schema.includes("create table if not exists public.site_content"));
});

test("related slugs are normalized like the product slug", () => {
  const base = {
    slug: "leaf-pen-stand",
    name: "Leaf Pen Stand",
    category: "pen-stands",
    price: 499,
  };
  const ok = validateProductInput({
    ...base,
    related: [" Leaf-Notebook ", "LEAF NOTEBOOK", "chai-coaster"],
  });
  assert.ok("product" in ok);
  if ("product" in ok) assert.deepEqual(ok.product.related, ["leaf-notebook", "chai-coaster"]);
  // Self-reference is still caught after normalization, junk still rejected.
  assert.ok("error" in validateProductInput({ ...base, related: ["Leaf-Pen-Stand"] }));
  assert.ok("error" in validateProductInput({ ...base, related: ["bad!"] }));
  assert.ok("error" in validateProductInput({ ...base, related: [42] }));
});

test("delivery date parsing: clear, valid, invalid (400 not 500)", () => {
  assert.deepEqual(parseDeliveryDate(""), { date: null });
  assert.deepEqual(parseDeliveryDate("   "), { date: null });
  assert.deepEqual(parseDeliveryDate(null), { date: null });
  assert.deepEqual(parseDeliveryDate(undefined), { date: null });
  assert.deepEqual(parseDeliveryDate("2026-12-20T00:00:00.000Z"), {
    date: "2026-12-20T00:00:00.000Z",
  });
  assert.ok("error" in parseDeliveryDate("not-a-date"));
  assert.ok("error" in parseDeliveryDate("2026-13-45"));
  assert.ok("error" in parseDeliveryDate(12345));
});

test("delivery date never reopens delivered/cancelled; clearing keeps status", () => {
  const date = "2026-12-20T00:00:00.000Z";
  assert.equal(statusAfterDeliveryDate("pending", date), "in_transit");
  assert.equal(statusAfterDeliveryDate("approved", date), "in_transit");
  assert.equal(statusAfterDeliveryDate("in_transit", date), "in_transit");
  assert.equal(statusAfterDeliveryDate("delivered", date), "delivered");
  assert.equal(statusAfterDeliveryDate("cancelled", date), "cancelled");
  for (const status of ["pending", "approved", "in_transit", "delivered", "cancelled"] as const) {
    assert.equal(statusAfterDeliveryDate(status, null), status);
  }
});

test("order mapper sanitisation", () => {
  assert.equal(sanitizeOrderStatus("in_transit"), "in_transit");
  assert.equal(sanitizeOrderStatus("shipped"), "pending");
  assert.equal(sanitizeOrderStatus(""), "pending");
  assert.equal(sanitizeOrderStatus(null), "pending");
  assert.equal(sanitizeOrderStatus(7), "pending");
  assert.deepEqual(sanitizeOrderItems("nope"), []);
  assert.deepEqual(sanitizeOrderItems(null), []);
  assert.deepEqual(
    sanitizeOrderItems([
      { slug: "leaf-pen-stand", qty: 2 },
      { slug: "", qty: 1 },
      { slug: "x", qty: 0 },
      { slug: "x", qty: -3 },
      { slug: "x", qty: "2" },
      { slug: 9, qty: 1 },
      null,
      "leaf",
      { slug: " chai-coaster ", qty: 1, extra: true },
    ]),
    [
      { slug: "leaf-pen-stand", qty: 2 },
      { slug: "chai-coaster", qty: 1 },
    ],
  );
});

test("content save keeps newlines in long fields, collapses single-line ones", () => {
  for (const key of [
    "hero_subtitle", "about_subtitle", "about_body", "process_subtitle",
    "help_subtitle", "help_note", "footer_blurb", "footer_promise",
  ] as const) {
    assert.ok(LONG_CONTENT_KEYS.includes(key), `${key} should be long`);
    assert.equal(normalizeContentValue(key, "  line one\n\nline two  "), "line one\n\nline two");
  }
  assert.equal(normalizeContentValue("hero_title", "  GROW\n  SMARTER "), "GROW SMARTER");
  assert.equal(normalizeContentValue("store_name", "TeaRX"), "TeaRX");
  assert.equal(contentFieldLabel("hero_subtitle"), "Home hero — Hero subtitle");
  assert.equal(contentFieldLabel("cod_enabled"), "Settings — Cash on delivery");
  // Round-trip: a saved long value survives the merge unchanged.
  const saved = normalizeContentValue("about_body", "a\n\nb");
  assert.equal(mergeContent([{ key: "about_body", value: saved }]).about_body, "a\n\nb");
});

test("admin role is not Google-only, safeguards stay", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const role = read("../src/lib/server/admin-role.ts");
  const panel = read("../src/app/api/admin/panel/route.ts");
  const page = read("../src/app/admin/page.tsx");
  // Local password session and Google session both resolve to a DB row.
  assert.ok(role.includes("getAccountSession"));
  assert.ok(role.includes("getSessionUser"));
  assert.ok(role.includes('r.role === "admin"'));
  // A local cookie never stands in for a Google-linked row, no hashes read.
  assert.ok(role.includes("!local.data.supabase_auth_id"));
  assert.ok(!role.includes("password,") && !panel.includes("password,"));
  // No Google-only promotion gate anywhere in API or UI.
  for (const src of [role, panel, page]) {
    assert.ok(!src.includes("Only Google-linked"));
    assert.ok(!src.includes("Google-linked accounts only"));
    assert.ok(!src.includes("disabled={!u.googleLinked}"));
  }
  // Safeguards: admin-only handler, no self-demote, no last-admin demote.
  assert.ok(panel.includes("adminGuard()"));
  assert.ok(panel.includes("You cannot demote yourself."));
  assert.ok(panel.includes("Cannot demote the last admin."));
});

test("vendor portal admin is guarded, footer links the vendors site and portal", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const route = read("../src/app/api/admin/vendors/route.ts");
  const page = read("../src/app/admin/page.tsx");
  const footer = read("../src/components/layout/Footer.tsx");
  // Guard runs first in both handlers — before body parsing and any
  // database access. No delete/update-verb handlers at all.
  const get = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"));
  const post = route.slice(route.indexOf("export async function POST"));
  assert.ok(get.indexOf("adminGuard()") < get.indexOf("getSupabaseServer()"));
  assert.ok(post.indexOf("adminGuard()") < post.indexOf("req.json()"));
  assert.ok(post.indexOf("adminGuard()") < post.indexOf("getSupabaseServer()"));
  assert.ok(!/export async function (PUT|PATCH|DELETE)/.test(route));
  assert.ok(!route.includes(".delete("));
  for (const t of ["tearx_vendor_signups", "tearx_collection_requests", "tearx_retailer_enquiries",
    "tearx_vendor_accounts", "tearx_vendor_payouts"])
    assert.ok(route.includes(t));
  assert.ok(route.includes("vendor_account_id") && route.includes("vendorAccountId"));
  assert.ok(route.includes('"Cache-Control": "no-store"'));
  // Allowlisted writes, zero-row detection, approved-only payouts.
  for (const a of ['"account:approval"', '"collection:status"', '"payout:create"'])
    assert.ok(route.includes(a));
  assert.ok(route.includes("isVendorApprovalStatus") && route.includes("isCollectionStatus"));
  assert.ok(route.includes("parseVendorPayoutInput") && route.includes("UUID_RE"));
  assert.ok(route.includes("!data?.length"));
  assert.ok(route.includes('account.approval_status !== "approved"'));
  // The browser only calls the guarded route — no keys or tables client-side.
  assert.ok(page.includes('"/api/admin/vendors"'));
  assert.ok(!page.includes("tearx_vendor_signups") && !page.includes("tearx_vendor_accounts"));
  assert.ok(!page.includes("SERVICE_ROLE"));
  // Honest payout copy: a record only, one total 10% pool, no guarantee.
  assert.ok(page.includes("one total pool divided among supplying vendors, not 10% each"));
  assert.ok(page.includes("no balance or formula"));
  assert.ok(page.includes("not a guaranteed amount"));
  for (const label of ["Requested", "Confirmed", "Collected", "Closed"]) assert.ok(page.includes(label));
  // Footer: vendors site plus a clearly separate vendor portal login.
  assert.ok(footer.includes('href="https://tearx-vendors.vercel.app"'));
  assert.ok(footer.includes("For chai vendors"));
  assert.ok(footer.includes('href="https://tearx-vendors.vercel.app/portal"'));
  assert.ok(footer.includes("Vendor portal login"));
});

test("vendor status allowlists and payout input validation", () => {
  for (const s of ["pending", "approved", "rejected"]) assert.equal(isVendorApprovalStatus(s), true);
  for (const s of ["new", "admin", "", null, 1]) assert.equal(isVendorApprovalStatus(s), false);
  for (const s of ["new", "scheduled", "collected", "closed"]) assert.equal(isCollectionStatus(s), true);
  for (const s of ["Requested", "approved", "", undefined]) assert.equal(isCollectionStatus(s), false);

  assert.deepEqual(
    parseVendorPayoutInput({ amount: "250.50", payoutDate: "2026-12-14", period: " Dec 2026 ", note: "" }),
    { value: { amount: 250.5, payoutDate: "2026-12-14", period: "Dec 2026", note: null } });
  assert.ok("value" in parseVendorPayoutInput({ amount: 1.1, payoutDate: "2026-12-14" }));
  assert.ok("value" in parseVendorPayoutInput({ amount: MAX_VENDOR_PAYOUT_INR, payoutDate: "2024-02-29" }));
  const bad = (body: Record<string, unknown>) => assert.ok("error" in parseVendorPayoutInput(body), JSON.stringify(body));
  bad({ amount: 0, payoutDate: "2026-12-14" });
  bad({ amount: -5, payoutDate: "2026-12-14" });
  bad({ amount: MAX_VENDOR_PAYOUT_INR + 1, payoutDate: "2026-12-14" });
  bad({ amount: 1.234, payoutDate: "2026-12-14" });
  bad({ amount: "12x", payoutDate: "2026-12-14" });
  bad({ amount: Number.NaN, payoutDate: "2026-12-14" });
  bad({ amount: 100, payoutDate: "2026-02-30" });
  bad({ amount: 100, payoutDate: "2026-2-3" });
  bad({ amount: 100, payoutDate: "14/12/2026" });
  bad({ amount: 100 });
  bad({ amount: 100, payoutDate: "2026-12-14", period: "x".repeat(81) });
  bad({ amount: 100, payoutDate: "2026-12-14", note: "x".repeat(501) });
  bad({ amount: 100, payoutDate: "2026-12-14", note: 5 });
});
