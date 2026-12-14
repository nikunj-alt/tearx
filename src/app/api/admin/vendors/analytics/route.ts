import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";

/**
 * Vendor operations analytics: aggregates only, computed in SQL
 * (tearx_admin_analytics) over an inclusive Asia/Kolkata date range.
 * Admin-only; no name, phone or note is in the result to leak.
 */
const noStore = { headers: { "Cache-Control": "no-store" } };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const params = new URL(req.url).searchParams;
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || to < from) {
    return NextResponse.json(
      { ok: false, error: "Pick a valid date range, start before end." },
      { status: 400, ...noStore });
  }
  const { data, error } = await getSupabaseServer()
    .rpc("tearx_admin_analytics", { p_from: from, p_to: to });
  if (error) {
    console.error("analytics error:", error.message);
    const invalid = (error.message || "").trim() === "invalid_range";
    return NextResponse.json(
      { ok: false, error: invalid ? "That range is too long — two years at most." : "Analytics could not be loaded." },
      { status: invalid ? 400 : 500, ...noStore });
  }
  return NextResponse.json({ ok: true, analytics: data }, noStore);
}
