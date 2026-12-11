import { NextRequest, NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { mapProductRow, resolveProductImage } from "@/lib/services/products";
import { validateProductInput } from "@/lib/validation";

export async function GET() {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const { data, error } = await getSupabaseServer()
      .from("ecobrew_products")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) {
      console.error("admin products fetch error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not load products." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, products: (data || []).map(mapProductRow) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const result = validateProductInput(body);
    if ("error" in result) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    const p = result.product;
    const { error } = await getSupabaseServer().from("ecobrew_products").upsert([
      {
        slug: p.slug,
        name: p.name,
        category: p.category,
        price: p.price,
        short_description: p.shortDescription,
        description: p.description,
        image: resolveProductImage(p.image, p.slug),
        impact: p.impact,
        in_stock: p.inStock,
        ...(p.stockCount !== undefined ? { stock_count: p.stockCount } : {}),
        featured: p.featured,
        related: p.related,
      },
    ]);
    if (error) {
      console.error("admin product save error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not save product." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("admin product save error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
