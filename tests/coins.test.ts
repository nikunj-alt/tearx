import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  allocateCoins,
  coinBalance,
  coinOrderBlock,
  coinsToInr,
  collectionGrams,
  eligibleCoinWeights,
  orderTotalPaise,
  poolCoinsForOrderTotal,
  redemptionBlock,
} from "../src/lib/coins.ts";

const w = (vendorAccountId: string, grams: number) => ({ vendorAccountId, grams });
const coinsOf = (rows: ReturnType<typeof allocateCoins>) =>
  Object.fromEntries(rows.map((r) => [r.vendorAccountId, r.coins]));

test("pool: 10% of the total charged in 10-paise coins, remainder dropped", () => {
  assert.equal(poolCoinsForOrderTotal(200), 200); // ₹200 -> ₹20 pool -> 200 coins
  assert.equal(coinsToInr(200), 20);
  assert.equal(poolCoinsForOrderTotal(25), 25);
  assert.equal(poolCoinsForOrderTotal(199), 199);
  assert.equal(poolCoinsForOrderTotal(200.99), 200); // sub-coin remainder not credited
  assert.equal(poolCoinsForOrderTotal(0.99), 0);
  assert.equal(poolCoinsForOrderTotal(0), 0);
  assert.equal(poolCoinsForOrderTotal(-50), 0);
  assert.equal(orderTotalPaise(199.99), 19999);
});

test("3 kg / 1 kg splits a ₹200 order's pool 150 / 50", () => {
  const rows = allocateCoins(poolCoinsForOrderTotal(200), [w("a", 3000), w("b", 1000)]);
  assert.deepEqual(coinsOf(rows), { a: 150, b: 50 });
  assert.equal(rows.find((r) => r.vendorAccountId === "a")?.sharePercent, 75);
});

test("largest remainder: odd pools still add up exactly, ties by vendor id", () => {
  // Equal thirds of 100: the spare coin goes to the lowest vendor id,
  // whatever order the weights arrive in.
  assert.deepEqual(coinsOf(allocateCoins(100, [w("c", 1000), w("a", 1000), w("b", 1000)])),
    { a: 34, b: 33, c: 33 });
  // 3.5 / 2.1 / 1.4: the biggest remainder (0.5) takes the spare coin.
  assert.deepEqual(coinsOf(allocateCoins(7, [w("a", 500), w("b", 300), w("c", 200)])),
    { a: 4, b: 2, c: 1 });
  // A share under one coin earns no credit; the pool is still exact.
  assert.deepEqual(coinsOf(allocateCoins(2, [w("a", 10000), w("b", 1)])), { a: 2, b: 0 });
  for (const [pool, grams] of [
    [199, [3333, 1111, 777, 42]], [25, [900, 800, 700]], [1000, [1, 2, 3, 5, 8, 13]],
    [37, [5000, 4999]], [3, [100, 100, 100, 100]],
  ] as Array<[number, number[]]>) {
    const rows = allocateCoins(pool, grams.map((g, i) => w(`v${i}`, g)));
    assert.equal(rows.reduce((s, r) => s + r.coins, 0), pool, `pool ${pool}`);
  }
});

test("no eligible vendors or no pool allocates nothing", () => {
  assert.deepEqual(allocateCoins(200, []), []);
  assert.deepEqual(allocateCoins(0, [w("a", 1000)]), []);
  assert.deepEqual(allocateCoins(200, [w("a", 0)]), []);
});

test("weights: approved, linked, collected, kg/g only, cumulative", () => {
  assert.equal(collectionGrams(1.5, "kg"), 1500);
  assert.equal(collectionGrams(250, "g"), 250);
  assert.equal(collectionGrams(2.5, "g"), 3); // round(), like SQL
  assert.equal(collectionGrams(3, "bag"), null);
  assert.equal(collectionGrams(3, "bucket"), null);
  assert.equal(collectionGrams(null, "kg"), null);
  const accounts = [
    { id: "a", approvalStatus: "approved" },
    { id: "b", approvalStatus: "approved" },
    { id: "c", approvalStatus: "pending" },
  ];
  const col = (vendorAccountId: string | null, status: string, actualQuantity: number | null, actualUnit: string | null) =>
    ({ vendorAccountId, status, actualQuantity, actualUnit });
  assert.deepEqual(eligibleCoinWeights(accounts, [
    col("a", "collected", 2, "kg"),
    col("a", "collected", 500, "g"), // cumulative with the 2 kg
    col("a", "scheduled", 9, "kg"), // not collected yet
    col("a", "collected", 4, "bag"), // no honest weight
    col("b", "collected", 1, "kg"),
    col("c", "collected", 9, "kg"), // not approved
    col(null, "collected", 9, "kg"), // unlinked public form
    col("b", "collected", null, null), // no actual recorded
  ]), [w("a", 2500), w("b", 1000)]);
});

test("order gate: start point, delivered only, once only, whole coins", () => {
  const starts = "2026-12-14T12:00:00.000Z";
  const order = { id: "ECB-1", status: "delivered", createdAt: "2026-12-15T00:00:00.000Z", total: 200 };
  assert.equal(coinOrderBlock(order, starts, []), null);
  assert.equal(coinOrderBlock(order, null, []), "program_not_started");
  // Historical delivered orders never earn a pool.
  assert.equal(coinOrderBlock({ ...order, createdAt: "2026-12-10T00:00:00.000Z" }, starts, []), "before_program");
  for (const status of ["pending", "approved", "in_transit", "cancelled"]) {
    assert.equal(coinOrderBlock({ ...order, status }, starts, []), "not_delivered", status);
  }
  // Double distribution is blocked in logic here, and by the unique
  // order_id in SQL (checked statically below).
  assert.equal(coinOrderBlock(order, starts, ["ECB-1"]), "already_distributed");
  assert.equal(coinOrderBlock({ ...order, total: 0.5 }, starts, []), "pool_too_small");
});

test("balance: holds, rejection releases, paid debits once — never twice", () => {
  const ledger = [{ coins: 300 }, { coins: 200 }];
  assert.deepEqual(coinBalance(ledger, []),
    { ledgerCoins: 500, heldCoins: 0, availableCoins: 500 });
  for (const status of ["pending", "approved"]) {
    assert.deepEqual(coinBalance(ledger, [{ coins: 200, status }]),
      { ledgerCoins: 500, heldCoins: 200, availableCoins: 300 }, status);
  }
  assert.deepEqual(coinBalance(ledger, [{ coins: 200, status: "rejected" }]),
    { ledgerCoins: 500, heldCoins: 0, availableCoins: 500 });
  // Paid = the negative ledger entry exists and the hold is gone.
  assert.deepEqual(coinBalance([...ledger, { coins: -200 }], [{ coins: 200, status: "paid" }]),
    { ledgerCoins: 300, heldCoins: 0, availableCoins: 300 });
});

test("redemption gate: 200-coin blocks, one active, enough available", () => {
  assert.equal(redemptionBlock(200, 500, false), null);
  assert.equal(redemptionBlock(400, 400, false), null);
  assert.equal(redemptionBlock(150, 500, false), "invalid_blocks");
  assert.equal(redemptionBlock(0, 500, false), "invalid_blocks");
  assert.equal(redemptionBlock(-200, 500, false), "invalid_blocks");
  assert.equal(redemptionBlock(200.5, 500, false), "invalid_blocks");
  assert.equal(redemptionBlock(200, 500, true), "active_request");
  assert.equal(redemptionBlock(600, 500, false), "insufficient");
  // Held coins are not available to promise again.
  const b = coinBalance([{ coins: 500 }], [{ coins: 400, status: "approved" }]);
  assert.equal(redemptionBlock(200, b.availableCoins, false), "insufficient");
});

test("migration: unique pool, own-row reads, RPC-only writes, stable codes", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261214010000_tearx_coins.sql", import.meta.url), "utf8");
  // One distribution per order, one active redemption, one debit.
  assert.match(sql, /order_id text not null unique references public\.ecobrew_orders\(id\)/);
  assert.match(sql, /tearx_coin_redemptions_one_active[\s\S]*?where status in \('pending','approved'\)/);
  assert.match(sql, /tearx_coin_ledger_settlement_vendor[\s\S]*?where settlement_id is not null/);
  assert.match(sql, /tearx_coin_ledger_redemption_debit[\s\S]*?where redemption_id is not null/);
  assert.match(sql, /coins bigint not null check \(coins > 0 and coins % 200 = 0\)/);
  assert.match(sql, /coins bigint not null check \(coins <> 0\)/);
  // RLS: own-row select for vendors, settlements policy-free, and no
  // browser-role write policy anywhere in the file.
  assert.equal((sql.match(/vendor_account_id = auth\.uid\(\)/g) || []).length, 2);
  assert.doesNotMatch(sql, /for (insert|update|delete|all) to (anon|authenticated)/);
  assert.doesNotMatch(sql, /create policy [a-z_]*settlements/);
  assert.match(sql, /revoke all on public\.tearx_coin_settlements from anon, authenticated/);
  // Four definer RPCs with a pinned search path; only the redemption
  // request is executable by a browser role, and only on auth.uid().
  assert.equal((sql.match(/security definer\s+set search_path = public/g) || []).length, 4);
  assert.match(sql, /grant execute on function public\.tearx_coins_request_redemption\(bigint\) to authenticated/);
  for (const fn of ["tearx_coins_distribute_order(text, text)",
    "tearx_coins_adjust(uuid, bigint, text, text)",
    "tearx_coins_decide_redemption(uuid, text, text)"]) {
    assert.ok(sql.includes(`grant execute on function public.${fn} to service_role`), fn);
    assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon, authenticated`), fn);
  }
  assert.match(sql, /v_vendor uuid := auth\.uid\(\)/);
  // The exact maths and gates, and every stable code the API maps.
  assert.match(sql, /v_total_paise := round\(v_order\.subtotal \* 100\)::bigint/);
  assert.match(sql, /v_pool := v_total_paise \/ 100/);
  assert.match(sql, /c\.actual_unit in \('kg','g'\)/);
  assert.match(sql, /a\.approval_status = 'approved'/);
  assert.match(sql, /order by c\.remainder desc, c\.vendor_account_id asc/);
  assert.match(sql, /where f\.coins > 0/);
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('tearx_coins_order:' \|\| p_order_id\)\)/);
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('tearx_coins_vendor:' \|\| v_vendor::text\)\)/);
  assert.match(sql, /v_row\.coins::numeric \/ 10, current_date/);
  assert.match(sql, /'TeaRX Coins redemption'/);
  assert.match(sql, /p_action = 'pay' and v_row\.status = 'approved'/);
  assert.match(sql, /abs\(p_coins\) > 1000000/);
  for (const code of ["program_not_started", "order_not_found", "before_program",
    "not_delivered", "already_distributed", "pool_too_small", "no_eligible_vendors",
    "not_approved", "invalid_blocks", "active_request", "insufficient",
    "reason_required", "vendor_not_found", "redemption_not_found", "invalid_transition"]) {
    assert.ok(sql.includes(`raise exception '${code}'`), code);
  }
  // Audit summaries carry no amounts, reasons or customer data.
  assert.doesNotMatch(sql, /customer/);
});

test("admin route: guarded RPC actions, customer never selected", () => {
  const route = readFileSync(new URL("../src/app/api/admin/vendors/route.ts", import.meta.url), "utf8");
  for (const action of ['case "coins:distribute"', 'case "coins:adjust"', 'case "coins:redemption"']) {
    assert.ok(route.includes(action), action);
  }
  for (const rpc of ["tearx_coins_distribute_order", "tearx_coins_adjust", "tearx_coins_decide_redemption"]) {
    assert.ok(route.includes(`db.rpc("${rpc}"`), rpc);
  }
  // The vendor-facing request RPC is never called with the service role.
  assert.doesNotMatch(route, /tearx_coins_request_redemption/);
  assert.doesNotMatch(route, /\.select\("[^"]*customer/);
  assert.match(route, /\.eq\("status", "delivered"\)\.gte\("created_at", startsAt\)/);
  // Both handlers guard before touching the database.
  assert.equal((route.match(/const guard = await adminGuard\(\);\s+if \(guard\) return guard;/g) || []).length, 2);
});
