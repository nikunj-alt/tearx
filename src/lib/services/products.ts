import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "../supabase";
import type { Category, Product } from "../types";
import type { ProductRow } from "../supabase-types";
import { products as staticProducts } from "../data/products";
import { effectiveInStock, sanitizeStockCount } from "../store-rules";

const db = supabase as SupabaseClient;

const staticImageBySlug = new Map<string, string>(
  staticProducts.map((p) => [p.slug, p.image]),
);

export function resolveProductImage(
  image: string | null | undefined,
  slug: string,
): string {
  const trimmed = (image || "").trim();
  const staticFallback = staticImageBySlug.get(slug);

  if (!trimmed || trimmed === "/logo.png") {
    return staticFallback ?? "/assets/aistudio/tearx_logo_4ef86950.webp";
  }

  // Prefer AI-generated .jpg product photos over legacy .svg placeholders.
  if (/^\/products\/[^/]+\.svg$/i.test(trimmed)) {
    return staticFallback ?? trimmed.replace(/\.svg$/i, ".jpg");
  }

  return trimmed;
}

export function mapProductRow(row: ProductRow): Product {
  const stockCount = sanitizeStockCount(row.stock_count);
  return {
    slug: row.slug,
    name: row.name,
    category: row.category as Category,
    price: Number(row.price),
    shortDescription: row.short_description || "",
    description: row.description || "",
    image: resolveProductImage(row.image, row.slug),
    impact: row.impact || undefined,
    inStock: effectiveInStock(row.in_stock !== false, stockCount),
    stockCount,
    featured: row.featured === true,
    related: (Array.isArray(row.related) ? row.related : []).filter(
      (x): x is string => typeof x === "string",
    ),
  };
}

/** Drop related slugs that are no longer in the catalogue, so a deleted
 *  product never leaks into the rendered page or its serialized props. */
export function pruneRelatedProducts(list: Product[]): Product[] {
  const slugs = new Set(list.map((p) => p.slug));
  return list.map((p) => ({
    ...p,
    related: (p.related ?? []).filter((slug) => slugs.has(slug)),
  }));
}

/**
 * Load the live catalogue from Supabase. Returns null when it cannot be
 * read (unconfigured or a failed fetch) and [] only for a genuinely empty
 * table. There is deliberately no static fallback: rendering a hardcoded
 * list is what showed deleted products and old prices on first load.
 */
export async function fetchProducts(): Promise<Product[] | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await db
      .from("ecobrew_products")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) {
      console.warn("Failed to fetch products from Supabase:", error.message);
      return null;
    }
    return pruneRelatedProducts((data ?? []).map(mapProductRow));
  } catch (e) {
    console.warn("Failed to fetch products:", e);
    return null;
  }
}

/** Create or update a product (admin). */
export async function upsertProduct(
  product: Partial<Product> & { slug: string },
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }
  try {
    const { error } = await db.from("ecobrew_products").upsert([
      {
        slug: product.slug,
        name: product.name ?? "",
        category: product.category ?? "decor",
        price: Number(product.price ?? 0),
        short_description: product.shortDescription ?? "",
        description: product.description ?? "",
        image: product.image ?? "/assets/aistudio/tearx_logo_4ef86950.webp",
        impact: product.impact ?? "",
        in_stock:
          typeof product.stockCount === "number"
            ? product.stockCount > 0
            : (product.inStock ?? true),
        ...(product.stockCount !== undefined
          ? { stock_count: product.stockCount }
          : {}),
        featured: product.featured ?? false,
        related: product.related ?? [],
      },
    ]);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

/** Delete a product (admin). */
export async function deleteProduct(
  slug: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }
  try {
    const { error } = await db.from("ecobrew_products").delete().eq("slug", slug);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

/** Flip only the stock flag of a product (admin quick action). */
export async function setProductStock(
  slug: string,
  inStock: boolean,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }
  try {
    if (inStock) {
      const { data } = await db
        .from("ecobrew_products")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();
      if (data && sanitizeStockCount(data.stock_count) === 0) {
        return { success: false, error: "Stock count is 0 — record units before marking this in stock." };
      }
    }
    const { error } = await db
      .from("ecobrew_products")
      .update({ in_stock: inStock })
      .eq("slug", slug);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // matches the storage bucket limit
// SVG excluded: it can embed scripts and uploaded images render site-side.
const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

/** Upload an image to the public product-images bucket (admin). */
export async function uploadProductImage(
  slug: string,
  file: File,
): Promise<{ url?: string; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { error: "Supabase is not configured." };
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { error: "Only PNG, JPEG, WebP or GIF images are allowed." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { error: "Image must be 5 MB or smaller." };
  }
  try {
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const path = `${slug.replace(/[^a-z0-9-]/gi, "_")}/${Date.now()}.${ext}`;
    const { error } = await db.storage
      .from("product-images")
      .upload(path, file, { upsert: true, contentType: file.type });
    if (error) return { error: error.message };
    const { data } = db.storage.from("product-images").getPublicUrl(path);
    return { url: data?.publicUrl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed." };
  }
}
