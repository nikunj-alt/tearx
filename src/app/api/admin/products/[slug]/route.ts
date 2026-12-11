import { NextRequest, NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { validateProductInput, SLUG_RE } from "@/lib/validation";
import { mapProductRow } from "@/lib/services/products";
import type { ProductRow } from "@/lib/supabase-types";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const guard = await adminGuard();
  if (guard) return guard;
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ ok: false, error: "Invalid slug." }, { status: 400 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const db = getSupabaseServer();
    const { data: existing, error: fetchError } = await db
      .from("ecobrew_products")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (fetchError) {
      console.error("admin product fetch error:", fetchError.message);
      return NextResponse.json({ ok: false, error: "Could not load product." }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Product not found." }, { status: 404 });
    }
    // Validate the merged product with the same rules as a full upsert.
    const current = mapProductRow(existing as ProductRow);
    const result = validateProductInput({
      ...current,
      ...body,
      slug,
    } as Record<string, unknown>);
    if ("error" in result) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    const p = result.product;
    const { error } = await db
      .from("ecobrew_products")
      .update({
        name: p.name,
        category: p.category,
        price: p.price,
        short_description: p.shortDescription,
        description: p.description,
        image: p.image,
        impact: p.impact,
        in_stock: p.inStock,
        ...(p.stockCount !== undefined ? { stock_count: p.stockCount } : {}),
        featured: p.featured,
        related: p.related,
      })
      .eq("slug", slug);
    if (error) {
      console.error("admin product update error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not save product." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("admin product patch error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const guard = await adminGuard();
  if (guard) return guard;
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ ok: false, error: "Invalid slug." }, { status: 400 });
  }
  try {
    const { error } = await getSupabaseServer().from("ecobrew_products").delete().eq("slug", slug);
    if (error) {
      console.error("admin product delete error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not delete product." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("admin product delete error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
