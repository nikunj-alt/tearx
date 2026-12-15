import { NextResponse, connection } from "next/server";
import {
  getSupabaseServer,
  isRealSupabaseConfigured,
} from "@/lib/services/supabase-server";

/**
 * GET /api/health — tiny uptime check that does one real, lightweight
 * database read (a head count on the catalogue) and returns nothing but
 * { ok: true }. No data, counts, config or secrets are exposed.
 *
 * Hit automatically by the GitHub Actions health-check workflow every
 * 6 hours and by a daily Vercel cron, so a paused/broken database shows
 * up as a failed check instead of a silently dead storefront. Fails
 * closed with 503 when the real database is not configured or the read
 * fails — the in-memory mock never counts as healthy.
 *
 * NOTE: `connection()` keeps this per-request. We deliberately do NOT
 * export `dynamic = "force-dynamic"` — Next 16 disallows that segment
 * config when `nextConfig.cacheComponents` is enabled.
 */
export async function GET() {
  await connection(); // per-request: a cached "ok" would check nothing
  const headers = { "Cache-Control": "no-store" };
  if (!isRealSupabaseConfigured()) {
    return NextResponse.json({ ok: false }, { status: 503, headers });
  }
  try {
    const { error } = await getSupabaseServer()
      .from("ecobrew_products")
      .select("slug", { count: "exact", head: true });
    if (error) {
      console.error("health check database read error:", error.message);
      return NextResponse.json({ ok: false }, { status: 503, headers });
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch (e) {
    console.error("health check failed:", e);
    return NextResponse.json({ ok: false }, { status: 503, headers });
  }
}
