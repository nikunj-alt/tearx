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
} from "../src/lib/validation.ts";
import { CONTENT_DEFAULTS, mergeContent } from "../src/lib/site-content.ts";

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
