import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { clientIp, checkRateLimit, recordRateLimitHit } from "@/lib/server/rate-limit";

export async function GET(req: NextRequest) {
  const userId = (req.nextUrl.searchParams.get("userId") ?? "").trim().toLowerCase();
  if (!userId || !/^[a-z0-9_.-]{3,24}$/.test(userId)) {
    return NextResponse.json({ taken: false });
  }
  const ip = clientIp(req);
  const lock = await checkRateLimit("check-userid", ip);
  if (lock.locked) {
    return NextResponse.json(
      { taken: false, error: "Too many attempts." },
      { status: 429 },
    );
  }
  await recordRateLimitHit("check-userid", ip, { maxFailures: 30, lockoutSeconds: 600 });
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ taken: false });
  }
  try {
    const { data } = await getSupabaseServer()
      .from("ecobrew_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    return NextResponse.json({ taken: Boolean(data) });
  } catch {
    return NextResponse.json({ taken: false });
  }
}
