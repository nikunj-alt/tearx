import "server-only";
import { cacheLife } from "next/cache";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { mapProductRow, pruneRelatedProducts } from "@/lib/services/products";
import type { ProductRow } from "@/lib/supabase-types";
import type { Product } from "@/lib/types";

/** Service client when configured, else the public anon client the browser
 *  already uses (ecobrew_products is publicly readable). */
function catalogClient(): SupabaseClient | null {
  if (isSupabaseServerConfigured()) return getSupabaseServer();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || /your[-_]|placeholder/i.test(url + key)) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * The live ECOBREW catalogue, read on the server so the first HTML already
 * carries the database products and prices — no hardcoded first paint for
 * slow phones, crawlers or link previews to catch.
 *
 * Cache Components/PPR is on (next.config), so this is `use cache` like
 * seoContent(): pages stay prerenderable, an admin edit reaches first paint
 * within about a minute, and ProductCatalogProvider still refetches and
 * listens to Realtime on the client, so an open page is never behind.
 * Fail-soft: missing config or a database error returns [], and the client
 * shows a loading state and fetches for itself rather than inventing prices.
 */
export async function getInitialProducts(): Promise<Product[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const db = catalogClient();
  if (!db) return [];
  try {
    const { data, error } = await db
      .from("ecobrew_products")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) {
      console.error("initial products read error:", error.message);
      return [];
    }
    return pruneRelatedProducts(((data ?? []) as ProductRow[]).map(mapProductRow));
  } catch (e) {
    console.error("initial products read failed:", e);
    return [];
  }
}
