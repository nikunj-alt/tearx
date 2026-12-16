import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { verifyPassword, isHashed, hashPassword } from "@/lib/auth/passwords";
import { setAccountCookie } from "@/lib/auth/account";
import { clientIp, checkRateLimit, recordRateLimitHit, resetRateLimit } from "@/lib/server/rate-limit";
import { verifyTurnstileToken } from "@/lib/server/turnstile";

const KIND = "login";
// Verified against when the user does not exist, so response timing does
// not reveal whether a user id is registered.
const DUMMY_HASH =
  "scrypt:AAAAAAAAAAAAAAAAAAAAAA==:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";
const GENERIC_ERROR = "Invalid user ID or password.";

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    const body = (await req.json().catch(() => ({}))) as {
      userId?: string;
      password?: string;
      turnstileToken?: unknown;
    };
    const userId = (body.userId ?? "").trim().toLowerCase();
    const password = body.password ?? "";

    const verification = await verifyTurnstileToken({ secret: process.env.TURNSTILE_SECRET_KEY, token: body.turnstileToken, remoteIp: ip });
    if (!verification.ok) {
      return NextResponse.json({ ok: false, error: "Please complete the verification, then try again." }, { status: verification.reason === "unavailable" ? 503 : 400 });
    }

    if (!userId || !password) {
      return NextResponse.json(
        { ok: false, error: "Please enter both User ID and Password." },
        { status: 400 },
      );
    }
    if (!isSupabaseServerConfigured()) {
      return NextResponse.json(
        { ok: false, error: "Server is not configured." },
        { status: 500 },
      );
    }

    // Locks are keyed by IP and by userId — either being locked blocks login.
    const ipLock = await checkRateLimit(KIND, ip);
    const userLock = await checkRateLimit(`${KIND}:user`, userId);
    const lock = ipLock.locked ? ipLock : userLock;
    if (lock.locked) {
      return NextResponse.json(
        { ok: false, error: `Too many attempts. Try again in ${lock.retryAfterSeconds}s.` },
        { status: 429 },
      );
    }

    const sb = getSupabaseServer();
    const { data, error } = await sb
      .from("ecobrew_users")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      console.error("login lookup error:", error.message);
      return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
    }

    // Google-linked rows have no usable password; treat them exactly like a
    // wrong password so this endpoint cannot be used to probe identities.
    const usable = data && !data.supabase_auth_id;
    const ok = await verifyPassword(password, usable ? data.password : DUMMY_HASH);
    if (!usable || !ok) {
      await recordRateLimitHit(KIND, ip);
      await recordRateLimitHit(`${KIND}:user`, userId);
      return NextResponse.json({ ok: false, error: GENERIC_ERROR }, { status: 401 });
    }

    // Silently upgrade legacy plaintext passwords to an scrypt hash.
    if (!isHashed(data.password)) {
      await sb
        .from("ecobrew_users")
        .update({ password: await hashPassword(password) })
        .eq("user_id", userId);
    }

    await resetRateLimit(KIND, ip);
    await resetRateLimit(`${KIND}:user`, userId);

    const account = {
      userId: data.user_id as string,
      name: (data.name as string) || "",
      email: (data.email as string) || "",
    };
    await setAccountCookie(account);
    return NextResponse.json({ ok: true, user: account });
  } catch (e) {
    console.error("login error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
