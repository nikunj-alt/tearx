import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client authenticated with the service_role key.
 *
 * service_role bypasses Row Level Security, so it must ONLY ever be used
 * inside API routes / server code that has already authenticated the caller
 * (e.g. the HMAC session cookie or the admin cookie). It is never shipped to
 * the browser.
 *
 * Required env: SUPABASE_URL (the NEXT_PUBLIC_* one is also accepted for the
 * URL only) and SUPABASE_SERVICE_ROLE_KEY.
 */

let cached: SupabaseClient | null = null;

import { randomUUID } from "node:crypto";
import { products as staticProducts } from "@/lib/data/products";
import type { ProductRow, UserRow, OrderRow, ContactRow } from "@/lib/supabase-types";

// In-memory mock database store for development / preview environments without Supabase keys.
// It mimics the Supabase PostgREST chain shapes the routes actually use:
//   select(cols, {count,head}).eq().in().order().limit().range() / .maybeSingle() / .single()
//   insert|upsert(rows).select().single()
//   update(fields).eq().select()   -> data = affected rows ([] when nothing matched)
//   delete().eq().select()         -> data = deleted rows
// Without a trailing .select(), mutations return data: null, like PostgREST.
type MockRow = Record<string, unknown>;
interface MockError { message: string; code?: string }
interface MockResult { data: MockRow[] | null; error: MockError | null; count: number | null }

interface MockDbStore {
  users: Map<string, UserRow>;
  products: Map<string, ProductRow>;
  orders: Map<string, OrderRow>;
  contacts: Map<string, ContactRow>;
  reviews: Map<string, MockRow>;
  siteContent: Map<string, MockRow>;
  vendorSignups: Map<string, MockRow>;
  collectionRequests: Map<string, MockRow>;
  retailerEnquiries: Map<string, MockRow>;
  vendorAccounts: Map<string, MockRow>;
  vendorPayouts: Map<string, MockRow>;
  vendorAdminMeta: Map<string, MockRow>;
  productionBatches: Map<string, MockRow>;
  collectionRouting: Map<string, MockRow>;
  vendorAuditLog: Map<string, MockRow>;
  coinProgram: Map<string, MockRow>;
  coinSettlements: Map<string, MockRow>;
  coinLedger: Map<string, MockRow>;
  coinRedemptions: Map<string, MockRow>;
  emailAlerts: Map<string, MockRow>;
  collectionPhotos: Map<string, MockRow>;
  vendorQrCards: Map<string, MockRow>;
  batchOutputs: Map<string, MockRow>;
  stockMovements: Map<string, MockRow>;
  shopOrders: Map<string, MockRow>;
  shopOrderItems: Map<string, MockRow>;
  storage: Map<string, string>;
}

const globalStore = globalThis as unknown as { __tearx_mock_db?: MockDbStore };

function getMockDb(): MockDbStore {
  if (!globalStore.__tearx_mock_db) {
    const productsMap = new Map<string, ProductRow>();
    for (const p of staticProducts) {
      productsMap.set(p.slug, {
        slug: p.slug,
        name: p.name,
        category: p.category,
        price: p.price,
        short_description: p.shortDescription || "",
        description: p.description || "",
        image: p.image || "",
        impact: p.impact || "",
        in_stock: p.inStock,
        stock_count: p.stockCount,
        featured: p.featured ?? false,
        related: p.related ?? [],
        created_at: new Date().toISOString(),
      });
    }

    globalStore.__tearx_mock_db = {
      users: new Map<string, UserRow>(),
      products: productsMap,
      orders: new Map<string, OrderRow>(),
      contacts: new Map<string, ContactRow>(),
      reviews: new Map<string, MockRow>(),
      siteContent: new Map<string, MockRow>(),
      vendorSignups: new Map<string, MockRow>(),
      collectionRequests: new Map<string, MockRow>(),
      retailerEnquiries: new Map<string, MockRow>(),
      vendorAccounts: new Map<string, MockRow>(),
      vendorPayouts: new Map<string, MockRow>(),
      vendorAdminMeta: new Map<string, MockRow>(),
      productionBatches: new Map<string, MockRow>(),
      collectionRouting: new Map<string, MockRow>(),
      vendorAuditLog: new Map<string, MockRow>(),
      // Empty on purpose: mock mode has no coins program start point, and
      // the coins RPCs stay unimplemented — money maths lives in SQL only.
      coinProgram: new Map<string, MockRow>(),
      coinSettlements: new Map<string, MockRow>(),
      coinLedger: new Map<string, MockRow>(),
      coinRedemptions: new Map<string, MockRow>(),
      emailAlerts: new Map<string, MockRow>(),
      collectionPhotos: new Map<string, MockRow>(),
      vendorQrCards: new Map<string, MockRow>(),
      batchOutputs: new Map<string, MockRow>(),
      stockMovements: new Map<string, MockRow>(),
      shopOrders: new Map<string, MockRow>(),
      shopOrderItems: new Map<string, MockRow>(),
      storage: new Map<string, string>(),
    };
  }
  // A store created before a table existed (dev HMR) gains it empty.
  globalStore.__tearx_mock_db.reviews ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.siteContent ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.vendorSignups ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.collectionRequests ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.retailerEnquiries ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.vendorAccounts ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.vendorPayouts ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.vendorAdminMeta ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.productionBatches ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.collectionRouting ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.vendorAuditLog ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.coinProgram ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.coinSettlements ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.coinLedger ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.coinRedemptions ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.emailAlerts ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.collectionPhotos ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.vendorQrCards ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.batchOutputs ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.stockMovements ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.shopOrders ??= new Map<string, MockRow>();
  globalStore.__tearx_mock_db.shopOrderItems ??= new Map<string, MockRow>();
  return globalStore.__tearx_mock_db;
}

/** Table -> its map + primary-key column. Null for tables the mock lacks. */
function mockTable(table: string): { rows: Map<string, MockRow>; pk: string } | null {
  const db = getMockDb();
  const tables: Record<string, { rows: Map<string, unknown>; pk: string }> = {
    ecobrew_users: { rows: db.users, pk: "user_id" },
    ecobrew_products: { rows: db.products, pk: "slug" },
    ecobrew_orders: { rows: db.orders, pk: "id" },
    ecobrew_contacts: { rows: db.contacts, pk: "id" },
    ecobrew_reviews: { rows: db.reviews, pk: "id" },
    site_content: { rows: db.siteContent, pk: "key" },
    tearx_vendor_signups: { rows: db.vendorSignups, pk: "id" },
    tearx_collection_requests: { rows: db.collectionRequests, pk: "id" },
    tearx_retailer_enquiries: { rows: db.retailerEnquiries, pk: "id" },
    tearx_vendor_accounts: { rows: db.vendorAccounts, pk: "id" },
    tearx_vendor_payouts: { rows: db.vendorPayouts, pk: "id" },
    tearx_vendor_admin_meta: { rows: db.vendorAdminMeta, pk: "entity_type,entity_id" },
    tearx_production_batches: { rows: db.productionBatches, pk: "id" },
    tearx_collection_routing: { rows: db.collectionRouting, pk: "collection_id" },
    tearx_vendor_audit_log: { rows: db.vendorAuditLog, pk: "id" },
    tearx_coin_program: { rows: db.coinProgram, pk: "id" },
    tearx_coin_settlements: { rows: db.coinSettlements, pk: "id" },
    tearx_coin_ledger: { rows: db.coinLedger, pk: "id" },
    tearx_coin_redemptions: { rows: db.coinRedemptions, pk: "id" },
    tearx_email_alerts: { rows: db.emailAlerts, pk: "id" },
    tearx_collection_photos: { rows: db.collectionPhotos, pk: "id" },
    tearx_vendor_qr_cards: { rows: db.vendorQrCards, pk: "vendor_account_id" },
    tearx_batch_outputs: { rows: db.batchOutputs, pk: "batch_id,product_slug" },
    tearx_stock_movements: { rows: db.stockMovements, pk: "id" },
    tearx_shop_orders: { rows: db.shopOrders, pk: "id" },
    tearx_shop_order_items: { rows: db.shopOrderItems, pk: "shop_order_id,product_slug" },
  };
  return (tables[table] as { rows: Map<string, MockRow>; pk: string } | undefined) ?? null;
}

/** Map key for a row; pk may be composite ("entity_type,entity_id"). */
const mockKeyOf = (row: MockRow, pk: string) =>
  pk.split(",").map((c) => String(row[c] ?? "")).join("\u0000");

type MockFilter = (item: MockRow) => boolean;

class MockQueryBuilder {
  private filters: MockFilter[] = [];
  private sortFn: ((a: MockRow, b: MockRow) => number) | null = null;
  private limitN: number | null = null;
  private rangeFrom = 0;
  private rangeTo: number | null = null;
  private wantCount = false;
  private head = false;

  constructor(
    private getItems: () => MockRow[],
    private tableError: MockError | null = null,
  ) {}

  select(_fields?: string, options?: { count?: string; head?: boolean }) {
    void _fields;
    this.wantCount = options?.count === "exact";
    this.head = options?.head === true;
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((item) => item[col] === val);
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((item) => set.has(item[col]));
    return this;
  }

  gte(col: string, val: unknown) {
    this.filters.push((item) => item[col] !== null && item[col] !== undefined
      && (item[col] as string) >= (val as string));
    return this;
  }

  lt(col: string, val: unknown) {
    this.filters.push((item) => item[col] !== null && item[col] !== undefined
      && (item[col] as string) < (val as string));
    return this;
  }

  order(col: string, options?: { ascending?: boolean }) {
    const asc = options?.ascending !== false;
    this.sortFn = (a, b) => {
      const va = a[col];
      const vb = b[col];
      if (va === vb) return 0;
      if (va === undefined || va === null) return 1;
      if (vb === undefined || vb === null) return -1;
      return ((va as string) > (vb as string) ? 1 : -1) * (asc ? 1 : -1);
    };
    return this;
  }

  limit(n: number) {
    this.limitN = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }

  private matched(): MockRow[] {
    let result = this.getItems().slice();
    for (const filter of this.filters) result = result.filter(filter);
    if (this.sortFn) result.sort(this.sortFn);
    return result;
  }

  private execute(): MockRow[] {
    let result = this.matched().slice(
      this.rangeFrom,
      this.rangeTo === null ? undefined : this.rangeTo + 1,
    );
    if (this.limitN !== null) result = result.slice(0, this.limitN);
    return result;
  }

  async maybeSingle(): Promise<{ data: MockRow | null; error: MockError | null }> {
    if (this.tableError) return { data: null, error: this.tableError };
    return { data: this.execute()[0] ?? null, error: null };
  }

  async single(): Promise<{ data: MockRow | null; error: MockError | null }> {
    if (this.tableError) return { data: null, error: this.tableError };
    const list = this.execute();
    if (list.length === 0) return { data: null, error: { message: "Row not found" } };
    return { data: list[0], error: null };
  }

  then<TResult1 = MockResult, TResult2 = never>(
    onfulfilled?: ((value: MockResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const result: MockResult = this.tableError
      ? { data: null, error: this.tableError, count: null }
      : {
          // head:true returns no rows, only the count, like PostgREST.
          data: this.head ? null : this.execute(),
          error: null,
          count: this.wantCount ? this.matched().length : null,
        };
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }
}

/** Deferred insert/upsert/update/delete: filters and .select() may still be
 *  chained, so the write runs once, when the chain is awaited (or
 *  .single()/.maybeSingle() is called). */
class MockMutationBuilder {
  private filters: MockFilter[] = [];
  private selected = false;
  private cached: MockResult | null = null;

  constructor(private run: (filters: MockFilter[]) => MockResult) {}

  eq(col: string, val: unknown) {
    this.filters.push((item) => item[col] === val);
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((item) => set.has(item[col]));
    return this;
  }

  select(_fields?: string) {
    void _fields;
    this.selected = true;
    return this;
  }

  private execute(): MockResult {
    this.cached ??= this.run(this.filters);
    return this.cached;
  }

  async maybeSingle(): Promise<{ data: MockRow | null; error: MockError | null }> {
    const { data, error } = this.execute();
    return { data: data?.[0] ?? null, error };
  }

  async single(): Promise<{ data: MockRow | null; error: MockError | null }> {
    const { data, error } = this.execute();
    if (error) return { data: null, error };
    if (!data?.length) return { data: null, error: { message: "Row not found" } };
    return { data: data[0], error: null };
  }

  then<TResult1 = MockResult, TResult2 = never>(
    onfulfilled?: ((value: MockResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const result = this.execute();
    // PostgREST returns affected rows only when .select() was chained.
    return Promise.resolve(
      this.selected || result.error ? result : { ...result, data: null },
    ).then(onfulfilled, onrejected);
  }
}

class MockSupabaseServerClient {
  from(table: string) {
    const target = mockTable(table);
    const tableError: MockError | null = target
      ? null
      : { message: `mock table ${table} not implemented` };
    const fail = () => new MockMutationBuilder(() => ({ data: null, error: tableError, count: null }));

    const withDefaults = (row: MockRow): MockRow => {
      const out = { ...row };
      if (["ecobrew_contacts", "ecobrew_reviews", "tearx_vendor_payouts", "tearx_vendor_audit_log",
           "tearx_production_batches", "tearx_coin_settlements", "tearx_coin_ledger",
           "tearx_coin_redemptions"].includes(table) && !out.id) {
        out.id = randomUUID();
      }
      if (table === "ecobrew_orders" && !out.id) out.id = `ECB-${Date.now()}`;
      if (table !== "site_content" && !out.created_at) {
        out.created_at = new Date().toISOString();
      }
      return out;
    };

    return {
      select: (fields?: string, options?: { count?: string; head?: boolean }) =>
        new MockQueryBuilder(
          () => (target ? Array.from(target.rows.values()) : []),
          tableError,
        ).select(fields, options),

      insert: (input: MockRow | MockRow[]) => {
        if (!target) return fail();
        return new MockMutationBuilder(() => {
          const rows = (Array.isArray(input) ? input : [input]).map(withDefaults);
          // Validate the whole batch first, like a single SQL insert.
          const seen = new Set<string>();
          for (const row of rows) {
            const key = mockKeyOf(row, target.pk);
            if (table === "ecobrew_users" && target.rows.has(key)) {
              return { data: null, error: { message: `User ID "${key}" is already taken.`, code: "23505" }, count: null };
            }
            if (
              table === "ecobrew_users" && row.supabase_auth_id &&
              [...target.rows.values()].some((u) => u.supabase_auth_id === row.supabase_auth_id)
            ) {
              return { data: null, error: { message: "duplicate supabase_auth_id", code: "23505" }, count: null };
            }
            if (
              table === "ecobrew_orders" && row.idempotency_key &&
              [...target.rows.values()].some(
                (o) => o.user_id === row.user_id && o.idempotency_key === row.idempotency_key,
              )
            ) {
              return { data: null, error: { message: "duplicate idempotency_key", code: "23505" }, count: null };
            }
            if (target.rows.has(key) || seen.has(key)) {
              return { data: null, error: { message: `duplicate ${target.pk}`, code: "23505" }, count: null };
            }
            seen.add(key);
          }
          for (const row of rows) target.rows.set(mockKeyOf(row, target.pk), row);
          return { data: rows, error: null, count: null };
        });
      },

      upsert: (
        input: MockRow | MockRow[],
        options?: { onConflict?: string; ignoreDuplicates?: boolean },
      ) => {
        if (!target) return fail();
        return new MockMutationBuilder(() => {
          const conflict = options?.onConflict ?? target.pk;
          const written: MockRow[] = [];
          for (const raw of Array.isArray(input) ? input : [input]) {
            const existing = [...target.rows.values()].find(
              (r) => mockKeyOf(r, conflict) === mockKeyOf(raw, conflict),
            );
            if (existing && options?.ignoreDuplicates) continue;
            const row = existing ? { ...existing, ...raw } : withDefaults(raw);
            target.rows.set(mockKeyOf(row, target.pk), row);
            written.push(row);
          }
          return { data: written, error: null, count: null };
        });
      },

      update: (fields: MockRow) => {
        if (!target) return fail();
        return new MockMutationBuilder((filters) => {
          const affected: MockRow[] = [];
          for (const [key, row] of [...target.rows.entries()]) {
            if (!filters.every((f) => f(row))) continue;
            const next = { ...row, ...fields };
            target.rows.delete(key);
            target.rows.set(mockKeyOf(next, target.pk) || key, next);
            affected.push(next);
          }
          return { data: affected, error: null, count: null };
        });
      },

      delete: () => {
        if (!target) return fail();
        return new MockMutationBuilder((filters) => {
          const affected: MockRow[] = [];
          for (const [key, row] of [...target.rows.entries()]) {
            if (!filters.every((f) => f(row))) continue;
            target.rows.delete(key);
            affected.push(row);
          }
          return { data: affected, error: null, count: null };
        });
      },
    };
  }

  async rpc(fn: string, args?: Record<string, unknown>) {
    if (fn === "is_admin") {
      const uid = args?.p_uid;
      const row = [...getMockDb().users.values()].find(
        (u) => (u as unknown as Record<string, unknown>).supabase_auth_id === uid,
      ) as unknown as Record<string, unknown> | undefined;
      return { data: row?.role === "admin", error: null };
    }
    if (fn === "tearx_decrement_stock" || fn === "tearx_restock_stock") {
      // Mirror of the SQL RPCs (single-threaded, so check-all-then-write is
      // atomic here too): tracked counts only, in_stock kept in sync.
      const raw = Array.isArray(args?.p_items) ? args.p_items : [];
      const wanted = new Map<string, number>();
      for (const it of raw as Array<Record<string, unknown>>) {
        const slug = String(it?.slug ?? "");
        const qty = Number(it?.qty);
        if (!slug || !Number.isInteger(qty) || qty <= 0) {
          return { data: null, error: { message: "invalid stock items" } };
        }
        wanted.set(slug, (wanted.get(slug) ?? 0) + qty);
      }
      const products = getMockDb().products as unknown as Map<string, MockRow>;
      if (fn === "tearx_decrement_stock") {
        for (const slug of [...wanted.keys()].sort()) {
          const row = products.get(slug);
          const count = typeof row?.stock_count === "number" ? row.stock_count : null;
          if (!row || row.in_stock === false || (count !== null && count < wanted.get(slug)!)) {
            return { data: { ok: false, slug, available: count ?? 0 }, error: null };
          }
        }
        for (const [slug, qty] of wanted) {
          const row = products.get(slug)!;
          if (typeof row.stock_count === "number") {
            row.stock_count -= qty;
            row.in_stock = row.stock_count > 0;
          }
        }
        return { data: { ok: true }, error: null };
      }
      for (const [slug, qty] of wanted) {
        const row = products.get(slug);
        if (row && typeof row.stock_count === "number") {
          row.stock_count += qty;
          row.in_stock = true;
        }
      }
      return { data: null, error: null };
    }
    // Rate-limit RPCs are intentionally unimplemented in mock mode; the
    // caller falls back to its in-memory limiter on error.
    return { data: null, error: { message: `mock rpc ${fn} not implemented` } };
  }

  storage = {
    from: () => ({
      upload: async (path: string) => {
        getMockDb().storage.set(path, "uploaded");
        return { data: { path }, error: null };
      },
      createSignedUrl: async () => ({ data: { signedUrl: "/products/leaf-pen-stand.jpg" }, error: null }),
      remove: async () => ({ data: [], error: null }),
      getPublicUrl: (path: string) => {
        return {
          data: {
            publicUrl: path.startsWith("http") ? path : `/products/leaf-pen-stand.jpg`,
          },
        };
      },
    }),
  };
}

let mockClientInstance: MockSupabaseServerClient | null = null;

function isRealKey(val: string | undefined): boolean {
  if (!val) return false;
  const s = val.trim().toLowerCase();
  return (
    s.length > 5 &&
    !s.includes("your-") &&
    !s.includes("your_") &&
    !s.includes("placeholder")
  );
}

/**
 * Mock mode is an explicit, non-production opt-in only
 * (TEARX_ALLOW_MOCK_DB=1). In production, missing/placeholder Supabase
 * config fails closed instead of silently serving an in-memory database
 * whose writes would be lost.
 */
export function isMockDbAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.TEARX_ALLOW_MOCK_DB === "1"
  );
}

export function isRealSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return isRealKey(url) && isRealKey(serviceKey);
}

export function isSupabaseServerConfigured(): boolean {
  return isRealSupabaseConfigured() || isMockDbAllowed();
}

export function getSupabaseServer(): SupabaseClient {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (isRealKey(url) && isRealKey(serviceKey)) {
    if (cached) return cached;
    cached = createClient(url!.replace(/\/+$/, ""), serviceKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return cached;
  }

  if (isMockDbAllowed()) {
    if (!mockClientInstance) {
      mockClientInstance = new MockSupabaseServerClient();
    }
    return mockClientInstance as unknown as SupabaseClient;
  }

  throw new Error(
    "Supabase server is not configured: set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY. " +
      "Refusing to fall back to an in-memory mock database.",
  );
}
