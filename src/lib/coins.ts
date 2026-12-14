/**
 * TeaRX Coins maths, mirrored exactly by the SQL RPCs in
 * supabase/migrations/20261214010000_tearx_coins.sql. The database is the
 * authority for every write; this module only previews and explains it.
 *
 * Rules: 10% of a delivered order's total charged (including shipping) is
 * ONE pool divided among supplying vendors — never 10% each. 1 coin is
 * 10 paise, so 10 coins = ₹1 and pool_coins = floor(total_paise / 100);
 * a sub-coin remainder is not credited to anyone. A vendor's weight is
 * their cumulative collected chai patti in kg/g on collections linked to
 * their approved portal account, up to the moment of distribution (bags
 * and buckets have no honest fixed weight, so they never count). Coins
 * are split by weight with the largest-remainder method, so the credited
 * coins always add up to the pool exactly. Vendors redeem in blocks of
 * 200 coins (₹20); a pending/approved redemption holds its coins, and a
 * paid one is a negative ledger entry, so nothing is ever double counted.
 */

/** 1 coin = 10 paise. */
export const COIN_PAISE = 10;
/** Redemption block: multiples of 200 coins (₹20) only. */
export const REDEMPTION_BLOCK_COINS = 200;
/** Bound on one manual adjustment, either direction (₹100,000 of coins). */
export const MAX_MANUAL_ADJUSTMENT_COINS = 1_000_000;

export const coinsToInr = (coins: number) => (coins * COIN_PAISE) / 100;

/** Order total charged (₹, shipping included) -> whole paise, like
 *  round(subtotal * 100) in SQL. */
export const orderTotalPaise = (totalInr: number) =>
  Number.isFinite(totalInr) ? Math.round(totalInr * 100) : 0;

/** 10% of the total, in whole 10-paise coins: floor(paise / 100). A
 *  sub-coin remainder (under ₹1 of order total per coin) is dropped. */
export const poolCoinsForTotalPaise = (totalPaise: number) =>
  totalPaise > 0 ? Math.floor(totalPaise / 100) : 0;

export const poolCoinsForOrderTotal = (totalInr: number) =>
  poolCoinsForTotalPaise(orderTotalPaise(totalInr));

/** One collected actual -> whole grams, or null when it cannot honestly
 *  weigh anything (bag/bucket, missing, or not above zero). Mirrors
 *  round(actual_quantity * 1000) / round(actual_quantity) in SQL; the
 *  epsilon only absorbs binary-float noise around exact gram values. */
export function collectionGrams(quantity: number | null | undefined, unit: string | null | undefined): number | null {
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0) return null;
  if (unit === "kg") return Math.round(quantity * 1000 + 1e-9);
  if (unit === "g") return Math.round(quantity + 1e-9);
  return null;
}

export interface CoinWeight { vendorAccountId: string; grams: number }
export interface CoinAllocation extends CoinWeight { coins: number; sharePercent: number }

/** Cumulative eligible weight per vendor: approved portal accounts only,
 *  collections linked to that account, status collected, actual in kg/g.
 *  Sorted by vendor id so every later step is deterministic. */
export function eligibleCoinWeights(
  accounts: Array<{ id: string; approvalStatus: string }>,
  collections: Array<{
    vendorAccountId: string | null; status: string;
    actualQuantity: number | null; actualUnit: string | null;
  }>,
): CoinWeight[] {
  const approved = new Set(accounts.filter((a) => a.approvalStatus === "approved").map((a) => a.id));
  const grams = new Map<string, number>();
  for (const c of collections) {
    if (!c.vendorAccountId || !approved.has(c.vendorAccountId) || c.status !== "collected") continue;
    const g = collectionGrams(c.actualQuantity, c.actualUnit);
    if (g === null) continue;
    grams.set(c.vendorAccountId, (grams.get(c.vendorAccountId) ?? 0) + g);
  }
  return [...grams.entries()]
    .filter(([, g]) => g > 0)
    .map(([vendorAccountId, g]) => ({ vendorAccountId, grams: g }))
    .sort((a, b) => (a.vendorAccountId < b.vendorAccountId ? -1 : a.vendorAccountId > b.vendorAccountId ? 1 : 0));
}

/**
 * Largest-remainder allocation of a whole-coin pool by weight. Exact
 * integer maths (BigInt), remainder ties broken by vendor id, and the
 * credited coins always sum to the pool. A vendor whose share is under
 * one coin can come out at 0 — the SQL then writes no ledger row for
 * them. Returns [] when there is no pool or nobody eligible.
 */
export function allocateCoins(poolCoins: number, weights: CoinWeight[]): CoinAllocation[] {
  const rows = weights
    .filter((w) => Number.isInteger(w.grams) && w.grams > 0)
    .sort((a, b) => (a.vendorAccountId < b.vendorAccountId ? -1 : a.vendorAccountId > b.vendorAccountId ? 1 : 0));
  const totalGrams = rows.reduce((s, w) => s + w.grams, 0);
  if (!Number.isInteger(poolCoins) || poolCoins <= 0 || !rows.length || totalGrams <= 0) return [];
  const pool = BigInt(poolCoins), basis = BigInt(totalGrams);
  const calc = rows.map((w) => {
    const numerator = pool * BigInt(w.grams);
    return { ...w, base: numerator / basis, remainder: numerator % basis };
  });
  const leftover = Number(pool - calc.reduce((s, r) => s + r.base, BigInt(0)));
  // calc is already in vendor-id order, so a stable sort by remainder
  // descending breaks ties by vendor id, exactly like the SQL.
  const bonus = new Set(
    [...calc].sort((a, b) => (a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1))
      .slice(0, leftover).map((r) => r.vendorAccountId),
  );
  return calc.map((r) => ({
    vendorAccountId: r.vendorAccountId, grams: r.grams,
    coins: Number(r.base) + (bonus.has(r.vendorAccountId) ? 1 : 0),
    sharePercent: (r.grams / totalGrams) * 100,
  }));
}

export type CoinOrderBlock =
  | "program_not_started" | "before_program" | "not_delivered"
  | "already_distributed" | "pool_too_small";

/** Why an order's pool cannot be distributed, or null when it can (the
 *  eligible-vendor check is separate, because weights move over time).
 *  Same codes the SQL RPC raises. */
export function coinOrderBlock(
  order: { id: string; status: string; createdAt: string; total: number },
  startsAt: string | null,
  settledOrderIds: ReadonlySet<string> | readonly string[],
): CoinOrderBlock | null {
  if (!startsAt) return "program_not_started";
  if (new Date(order.createdAt).getTime() < new Date(startsAt).getTime()) return "before_program";
  if (order.status !== "delivered") return "not_delivered";
  const settled = settledOrderIds instanceof Set ? settledOrderIds : new Set(settledOrderIds);
  if (settled.has(order.id)) return "already_distributed";
  if (poolCoinsForOrderTotal(order.total) <= 0) return "pool_too_small";
  return null;
}

export interface CoinBalance {
  /** Sum of the ledger: credits and adjustments minus paid debits. */
  ledgerCoins: number;
  /** Coins held by pending/approved redemptions (not yet debited). */
  heldCoins: number;
  /** What the vendor can still redeem: ledger minus holds. */
  availableCoins: number;
}

/** Balance from one vendor's ledger and redemptions. A paid redemption
 *  already has its negative ledger entry and is no longer a hold, and a
 *  rejected one simply releases its hold — no double counting. */
export function coinBalance(
  ledger: Array<{ coins: number }>,
  redemptions: Array<{ coins: number; status: string }>,
): CoinBalance {
  const ledgerCoins = ledger.reduce((s, e) => s + e.coins, 0);
  const heldCoins = redemptions
    .filter((r) => r.status === "pending" || r.status === "approved")
    .reduce((s, r) => s + r.coins, 0);
  return { ledgerCoins, heldCoins, availableCoins: ledgerCoins - heldCoins };
}

export type RedemptionBlock = "invalid_blocks" | "active_request" | "insufficient";

/** Why a redemption request would be refused, or null when it is fine.
 *  Same stable codes tearx_coins_request_redemption raises (its
 *  not_approved check needs the account, so it lives in SQL only). */
export function redemptionBlock(
  coins: number, availableCoins: number, hasActiveRequest: boolean,
): RedemptionBlock | null {
  if (!Number.isInteger(coins) || coins <= 0 || coins % REDEMPTION_BLOCK_COINS !== 0) return "invalid_blocks";
  if (hasActiveRequest) return "active_request";
  if (coins > availableCoins) return "insufficient";
  return null;
}
