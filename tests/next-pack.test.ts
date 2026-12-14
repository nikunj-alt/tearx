import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import QRCode from "qrcode";
import jsQR from "jsqr";
import {
  analyticsIsEmpty, approvedAlert, badgesForGrams, batchQrUrl,
  canTransitionShopOrder, coinsCreditedAlert, deliverEmailAlert,
  pickupPlannedAlert, proofStoragePath, proofUploadProblem, publicArea,
  publicBatchPatti, publicVendorCard, redemptionAlert, shopOrderTotal,
  stockReading, unappliedReady, vendorGramsFromCollections, vendorQrUrl,
  type EmailAlert,
} from "../src/lib/next-pack.ts";
import { sniffImageType } from "../src/lib/validation.ts";

const sql = readFileSync(
  new URL("../supabase/migrations/20261214020000_tearx_next_pack.sql", import.meta.url), "utf8");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

/* ------------------------------------------------------------------ badges */
test("badges: real kg/g thresholds, recognition only", () => {
  assert.deepEqual(badgesForGrams(0), []);
  assert.deepEqual(badgesForGrams(1).map((b) => b.label), ["First Collection"]);
  assert.deepEqual(badgesForGrams(4_999).map((b) => b.id), ["first"]);
  assert.deepEqual(badgesForGrams(5_000).map((b) => b.id), ["first", "5kg"]);
  assert.deepEqual(badgesForGrams(100_000).map((b) => b.id), ["first", "5kg", "25kg", "100kg"]);
  const rows = [
    { vendorAccountId: "a", status: "collected", actualQuantity: 2.5, actualUnit: "kg" },
    { vendorAccountId: "a", status: "collected", actualQuantity: 500, actualUnit: "g" },
    { vendorAccountId: "a", status: "collected", actualQuantity: 9, actualUnit: "bag" },
    { vendorAccountId: "a", status: "scheduled", actualQuantity: 50, actualUnit: "kg" },
    { vendorAccountId: "b", status: "collected", actualQuantity: 50, actualUnit: "kg" },
  ];
  assert.equal(vendorGramsFromCollections("a", rows), 3000); // bags never become kg
});

/* ------------------------------------------------------------ email triggers */
test("email triggers: transitions only, dedupe keys carry the event", () => {
  const vendor = { id: "v1", stallName: "Chai Point" };
  assert.equal(approvedAlert(vendor, "approved", "approved"), null);
  assert.equal(approvedAlert(vendor, "pending", "rejected"), null);
  assert.equal(approvedAlert(vendor, "pending", "approved")?.dedupeKey, "approved:v1");

  const c = { id: "c1", reference: "TXC-1", vendorAccountId: "v1" };
  const plan = { status: "scheduled", plannedDate: "2026-12-20", plannedTime: "5 pm" };
  assert.ok(pickupPlannedAlert(c, { status: "new", plannedDate: null, plannedTime: null }, plan));
  assert.equal(pickupPlannedAlert(c, plan, plan), null); // re-save emails nobody
  assert.equal(pickupPlannedAlert({ ...c, vendorAccountId: null },
    { status: "new", plannedDate: null, plannedTime: null }, plan), null);
  assert.equal(pickupPlannedAlert(c, plan, { ...plan, status: "closed" }), null);
  assert.equal(pickupPlannedAlert(c, plan,
    { status: "scheduled", plannedDate: null, plannedTime: null }), null);
  // A new time is a new alert; the same time dedupes.
  const later = pickupPlannedAlert(c, plan, { ...plan, plannedDate: "2026-12-21" });
  assert.ok(later && later.dedupeKey !== pickupPlannedAlert(c,
    { status: "new", plannedDate: null, plannedTime: null }, plan)?.dedupeKey);

  const credit = coinsCreditedAlert({ id: "l1", vendorAccountId: "v1", coins: 150, orderReference: "ECB-1" });
  assert.equal(credit?.dedupeKey, "coins:l1");
  assert.equal(coinsCreditedAlert({ id: "l2", vendorAccountId: "v1", coins: 0, orderReference: null }), null);
  for (const status of ["approved", "rejected", "paid"]) {
    assert.equal(redemptionAlert({ id: "r1", vendorAccountId: "v1", coins: 200, status })?.dedupeKey,
      `redemption:r1:${status}`);
  }
  assert.equal(redemptionAlert({ id: "r1", vendorAccountId: "v1", coins: 200, status: "pending" }), null);
  // No customer or private field can ride in an alert body.
  for (const a of [credit, later, approvedAlert(vendor, "pending", "approved")]) {
    assert.doesNotMatch(`${a?.subject} ${a?.text}`, /customer|admin note|phone|@/i);
  }
});

test("email delivery stub: dedupe, failure never sent, never throws", async () => {
  const alert = approvedAlert({ id: "v1", stallName: "Chai Point" }, "pending", "approved") as EmailAlert;
  // A claim store with the SQL semantics: new or failed claims, sent/sending refuse.
  const store = new Map<string, { id: string; status: string }>();
  const sentMail: string[] = [];
  let mailWorks = false;
  const deps = {
    recipient: async () => "vendor@example.invalid",
    claim: async (a: EmailAlert) => {
      const row = store.get(a.dedupeKey);
      if (!row) { store.set(a.dedupeKey, { id: "a1", status: "sending" }); return "a1"; }
      if (row.status === "failed") { row.status = "sending"; return row.id; }
      return null;
    },
    mark: async (id: string, status: "sent" | "failed") => {
      for (const row of store.values()) if (row.id === id) row.status = status;
    },
    send: async (m: { to: string }) => { if (mailWorks) sentMail.push(m.to); return mailWorks; },
  };
  assert.equal(await deliverEmailAlert(alert, deps), "failed"); // SMTP down
  assert.equal(store.get(alert.dedupeKey)?.status, "failed");
  mailWorks = true;
  assert.equal(await deliverEmailAlert(alert, deps), "sent"); // failed reclaims
  assert.equal(await deliverEmailAlert(alert, deps), "duplicate"); // never twice
  assert.equal(sentMail.length, 1);
  assert.equal(await deliverEmailAlert(null, deps), "skipped");
  assert.equal(await deliverEmailAlert({ ...alert, dedupeKey: "x:1" },
    { ...deps, claim: async () => { throw new Error("db down"); } }), "failed");
});

/* ------------------------------------------------------------------- proofs */
test("proof upload validation: magic bytes, 5 MiB, no GIF", () => {
  const png = sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]));
  const gif = sniffImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1]));
  assert.equal(proofUploadProblem(1000, png, "ok"), null);
  assert.match(proofUploadProblem(1000, gif, null) ?? "", /JPEG, PNG or WebP/);
  assert.match(proofUploadProblem(1000, null, null) ?? "", /JPEG/);
  assert.match(proofUploadProblem(5 * 1024 * 1024 + 1, png, null) ?? "", /5 MB/);
  assert.match(proofUploadProblem(0, png, null) ?? "", /empty/);
  assert.match(proofUploadProblem(1000, png, "x".repeat(301)) ?? "", /300/);
  assert.equal(proofStoragePath("c", "p", "jpg"), "c/p.jpg");
  const route = read("../src/app/api/admin/vendors/photos/route.ts");
  assert.match(route, /adminGuard\(\)/);
  assert.match(route, /createSignedUrl\(p\.storage_path, SIGNED_SECONDS\)/);
  assert.match(route, /SIGNED_SECONDS = 300/);
  assert.doesNotMatch(route, /getPublicUrl/);
});

/* ----------------------------------------------------------------------- QR */
/** Render the bundled generator's modules to pixels and decode them back. */
function decodeQr(url: string): string | null {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const size = qr.modules.size, scale = 8, quiet = 4;
  const dim = (size + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(dim * dim * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!qr.modules.data[y * size + x]) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + quiet) * scale + dy) * dim + (x + quiet) * scale + dx) * 4;
      pixels[i] = 11; pixels[i + 1] = 61; pixels[i + 2] = 46; pixels[i + 3] = 255;
    }
  }
  return jsQR(pixels, dim, dim)?.data ?? null;
}

test("QR: vendor and batch codes decode to exactly their public URLs", () => {
  const token = "123e4567-e89b-42d3-a456-426614174000";
  assert.equal(decodeQr(vendorQrUrl(token)), `https://tearx.vercel.app/v/${token}`);
  assert.equal(decodeQr(batchQrUrl(token)), `https://tearx.vercel.app/batch/${token}`);
  // Bundled and pinned; no external QR service anywhere in the admin.
  const pkg = JSON.parse(read("../package.json"));
  assert.equal(pkg.dependencies.qrcode, "1.5.4");
  assert.doesNotMatch(read("../src/components/admin/VendorNextPack.tsx"),
    /qrserver|chart\.googleapis|quickchart|api\.qr/);
});

/* ------------------------------------------------------------------ privacy */
test("traceability privacy: safe fields only, phone-like areas dropped", () => {
  assert.equal(publicArea("MG Road, Indore"), "MG Road, Indore");
  assert.equal(publicArea("Sector 12"), "Sector 12");
  assert.equal(publicArea("Call 98765 43210 near MG Road"), null);
  assert.equal(publicArea("someone@example.com"), null);
  assert.equal(publicArea(""), null);
  const patti = publicBatchPatti([
    { area: "MG Road", status: "collected", actualQuantity: 3, actualUnit: "kg" },
    { area: "MG Road", status: "collected", actualQuantity: 500, actualUnit: "g" },
    { area: "9876543210", status: "collected", actualQuantity: 2, actualUnit: "bag" },
    { area: "Palasia", status: "scheduled", actualQuantity: 99, actualUnit: "kg" },
  ]);
  assert.deepEqual(patti, { collections: 3, areas: ["MG Road"], grams: 3500, bags: 2, buckets: 0 });
  const card = publicVendorCard({
    stallName: "Chai Point", city: "Indore", approvalStatus: "approved",
    revoked: false, grams: 6000, collectedCount: 4,
  });
  assert.deepEqual(Object.keys(card ?? {}).sort(),
    ["badge", "badges", "city", "collectedCount", "grams", "stallName"]);
  assert.equal(publicVendorCard({
    stallName: "x", city: "y", approvalStatus: "approved", revoked: true, grams: 1, collectedCount: 1,
  }), null);
  assert.equal(publicVendorCard({
    stallName: "x", city: "y", approvalStatus: "pending", revoked: false, grams: 1, collectedCount: 1,
  }), null);
  // The server loader never even selects private columns; pages are noindex.
  const trace = read("../src/lib/server/public-trace.ts");
  assert.doesNotMatch(trace, /phone|email|admin_note|condition_note|full_name|tearx_coin/);
  assert.match(trace, /public_enabled !== true/);
  assert.match(trace, /card\.revoked_at/);
  for (const page of ["../src/app/v/[token]/page.tsx", "../src/app/batch/[token]/page.tsx"]) {
    assert.match(read(page), /robots: \{ index: false, follow: false \}/);
    assert.doesNotMatch(read(page), /CO2|carbon/i);
  }
});

/* --------------------------------------------------------------- stock/shop */
test("stock planner: unapplied kept separate, untracked is not zero", () => {
  const outputs = [
    { plannedQty: 30, readyQty: 20, damagedQty: 2, appliedQty: 12 },
    { plannedQty: 10, readyQty: 5, damagedQty: 0, appliedQty: 5 },
  ];
  assert.equal(unappliedReady(outputs[0]), 8);
  assert.deepEqual(stockReading(20, outputs),
    { tracked: true, storeStock: 20, unappliedReady: 8, stockLeftIfApplied: 28 });
  assert.deepEqual(stockReading(null, outputs),
    { tracked: false, storeStock: null, unappliedReady: 8, stockLeftIfApplied: null });
});

test("shop orders: snapshot totals and the SQL transition map", () => {
  assert.equal(shopOrderTotal([
    { unitPriceInr: 99, quantity: 4 }, { unitPriceInr: 25, quantity: 10 },
  ]), 646);
  assert.ok(canTransitionShopOrder("new", "approved"));
  assert.ok(canTransitionShopOrder("ready", "fulfilled"));
  assert.ok(canTransitionShopOrder("approved", "cancelled"));
  assert.equal(canTransitionShopOrder("new", "fulfilled"), false);
  assert.equal(canTransitionShopOrder("fulfilled", "cancelled"), false);
  assert.equal(canTransitionShopOrder("cancelled", "new"), false);
  assert.equal(canTransitionShopOrder("ready", "new"), false);
});

test("analytics empty: zeros and missing both read empty", () => {
  assert.ok(analyticsIsEmpty(null));
  assert.ok(analyticsIsEmpty({
    collected_count: 0, total_grams: 0, funnel: { requests: 0 },
    coins: { credited: 0, redeemed_paid: 0, liability_coins: 0 },
    shops: { enquiries: 0, orders: 0 }, batches: { count: 0 },
  }));
  assert.equal(analyticsIsEmpty({ collected_count: 1 }), false);
  assert.equal(analyticsIsEmpty({ coins: { liability_coins: 200 } }), false);
});

/* ---------------------------------------------------------------------- SQL */
test("migration: private bucket, own-row reads, no client writes", () => {
  assert.match(sql, /'tearx-collection-proofs', 'tearx-collection-proofs', false, 5242880/);
  assert.match(sql, /array\['image\/jpeg','image\/png','image\/webp'\]/);
  assert.doesNotMatch(sql, /for (insert|update|delete|all) to (anon|authenticated)/);
  for (const table of ["tearx_email_alerts", "tearx_collection_photos", "tearx_vendor_qr_cards",
    "tearx_batch_outputs", "tearx_stock_movements", "tearx_shop_orders", "tearx_shop_order_items"]) {
    assert.ok(sql.includes(`alter table public.${table} enable row level security`), table);
    assert.ok(sql.includes(`revoke all on public.${table} from anon, authenticated`), table);
  }
  assert.match(sql, /c\.vendor_account_id = auth\.uid\(\)/);
  assert.match(sql, /public_enabled boolean not null default false/);
  assert.match(sql, /check \(applied_qty <= ready_qty\)/);
  assert.match(sql, /quantity integer not null check \(quantity between 1 and 500\)/);
  assert.match(sql, /'account','signup','retailer','shop_order'/);
});

test("migration RPCs: dedupe, idempotent stock, priced in SQL, grants", () => {
  // Email claim reclaims failed only.
  assert.match(sql, /on conflict \(dedupe_key\) do nothing/);
  assert.match(sql, /where dedupe_key = p_dedupe_key and status = 'failed'/);
  // Batch apply: unapplied only, untracked refused unless initialized,
  // movement idempotency, retry no-op.
  assert.match(sql, /o\.ready_qty - o\.applied_qty\) as delta/);
  assert.match(sql, /raise exception 'untracked_stock'/);
  assert.match(sql, /any \(coalesce\(p_initialize_slugs, '\{\}'\)\)/);
  assert.match(sql, /on conflict \(idempotency_key\) do nothing/);
  assert.match(sql, /'noop', v_units = 0/);
  // Shop submit prices from the catalogue, never the payload, moves no stock.
  assert.match(sql, /join public\.ecobrew_products p on p\.slug = l\.slug/);
  assert.match(sql, /'TXS-' \|\| upper/);
  const submit = sql.split("tearx_shop_order_submit")[1].split("tearx_shop_order_transition")[0];
  assert.doesNotMatch(submit, /update public\.ecobrew_products/);
  assert.doesNotMatch(submit, /unit_price_inr.*p_payload|p_payload.*price/);
  // Transition: first approval only, insufficient refuses, restore once.
  assert.match(sql, /p_status = 'approved' and v\.stock_decremented_at is null/);
  assert.match(sql, /raise exception 'insufficient_stock'/);
  assert.match(sql, /v\.stock_restored_at is null/);
  assert.match(sql, /reason = 'shop_order_approved'/);
  // Analytics aggregates in Asia/Kolkata; vendor RPCs act on auth.uid() only.
  assert.match(sql, /at time zone 'Asia\/Kolkata'/);
  assert.equal((sql.match(/v_uid uuid := auth\.uid\(\)/g) || []).length, 2);
  for (const fn of ["tearx_email_claim(text, uuid, text, text, text)",
    "tearx_batch_apply_stock(uuid, text, text[])",
    "tearx_shop_order_transition(uuid, text, text)",
    "tearx_admin_analytics(date, date)"]) {
    assert.ok(sql.includes(`grant execute on function public.${fn} to service_role`), fn);
    assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon, authenticated`), fn);
  }
  assert.ok(sql.includes("grant execute on function public.tearx_shop_order_submit(jsonb) to anon, authenticated, service_role"));
  assert.ok(sql.includes("grant execute on function public.tearx_vendor_qr_card() to authenticated"));
  assert.ok(sql.includes("grant execute on function public.tearx_vendor_totals() to authenticated"));
});

test("admin routes: guarded, alerts after writes, coins untouched", () => {
  const route = read("../src/app/api/admin/vendors/route.ts");
  for (const action of ['case "qr:issue"', 'case "batch:public"', 'case "batch:output"',
    'case "batch:apply-stock"', 'case "shop-order:status"', 'case "shop-order:note"']) {
    assert.ok(route.includes(action), action);
  }
  assert.match(route, /sendVendorAlert\(db, approvedAlert\(/);
  assert.match(route, /pickupPlannedAlert\(/);
  assert.match(route, /coinsCreditedAlert\(/);
  assert.match(route, /redemptionAlert\(/);
  assert.doesNotMatch(route, /\.select\("[^"]*customer/);
  assert.match(read("../src/app/api/admin/vendors/analytics/route.ts"), /adminGuard\(\)/);
  // Order email behaviour rides the shared sender, unchanged text.
  const email = read("../src/lib/server/email.ts");
  assert.match(email, /export async function sendPlainEmail/);
  assert.match(email, /sendPlainEmail\(\{ to: order\.to, \.\.\.orderEmailText\(order\) \}\)/);
  assert.match(email, /TeaRX order confirmed/);
});
