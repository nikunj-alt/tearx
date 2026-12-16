import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { hashPassword } from "@/lib/auth/passwords";
import { setAccountCookie } from "@/lib/auth/account";
import { clientIp, checkRateLimit, recordRateLimitHit } from "@/lib/server/rate-limit";
import { isValidEmail, isValidPassword, MIN_PASSWORD_LENGTH } from "@/lib/validation";
import { verifyTurnstileToken } from "@/lib/server/turnstile";

const USER_ID_RE = /^[a-z0-9_.-]{3,24}$/;

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    const lock = await checkRateLimit("register", ip);
    if (lock.locked) {
      return NextResponse.json(
        { ok: false, error: `Too many attempts. Try again in ${lock.retryAfterSeconds}s.` },
        { status: 429 },
      );
    }
    await recordRateLimitHit("register", ip, { maxFailures: 10, lockoutSeconds: 600 });

    const body = (await req.json().catch(() => ({}))) as {
      userId?: string;
      password?: string;
      name?: string;
      email?: string;
      phone?: string;
      address?: string;
      city?: string;
      state?: string;
      pincode?: string;
      turnstileToken?: unknown;
    };

    const userId = (body.userId ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const email = (body.email ?? "").trim().toLowerCase();

    const verification = await verifyTurnstileToken({ secret: process.env.TURNSTILE_SECRET_KEY, token: body.turnstileToken, remoteIp: ip });
    if (!verification.ok) {
      return NextResponse.json({ ok: false, error: "Please complete the verification, then try again." }, { status: verification.reason === "unavailable" ? 503 : 400 });
    }

    // `g_` ids are reserved for Google identities keyed by auth id.
    if (!USER_ID_RE.test(userId) || userId.startsWith("g_")) {
      return NextResponse.json(
        { ok: false, error: "User ID must be 3–24 chars: lowercase letters, numbers, _ . - only." },
        { status: 400 },
      );
    }
    if (!isValidPassword(password)) {
      return NextResponse.json(
        { ok: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` },
        { status: 400 },
      );
    }
    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid email address." },
        { status: 400 },
      );
    }
    if (!isSupabaseServerConfigured()) {
      return NextResponse.json({ ok: false, error: "Server is not configured." }, { status: 500 });
    }

    const sb = getSupabaseServer();

    const { data: existing } = await sb.from("ecobrew_users").select("user_id").eq("user_id", userId).maybeSingle();
    if (existing) {
      return NextResponse.json(
        { ok: false, error: `User ID "${userId}" is already taken. Every user must have a unique ID.` },
        { status: 409 },
      );
    }
    if (email) {
      const { data: emailOwner } = await sb
        .from("ecobrew_users")
        .select("user_id")
        .ilike("email", email)
        .maybeSingle();
      if (emailOwner) {
        return NextResponse.json(
          { ok: false, error: "An account with this email already exists. Try signing in." },
          { status: 409 },
        );
      }
    }

    const cap = (value: string | undefined, max: number) => (value ?? "").slice(0, max);
    const { error } = await sb.from("ecobrew_users").insert([
      {
        user_id: userId,
        password: await hashPassword(password),
        name: cap(body.name, 120),
        email,
        phone: cap(body.phone, 20),
        address: cap(body.address, 500),
        city: cap(body.city, 100),
        state: cap(body.state, 100),
        pincode: cap(body.pincode, 6),
        created_at: new Date().toISOString(),
      },
    ]);

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { ok: false, error: `User ID "${userId}" is already taken.` },
          { status: 409 },
        );
      }
      console.error("register insert error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not create account." }, { status: 500 });
    }

    await setAccountCookie({ userId, name: cap(body.name, 120), email });
    return NextResponse.json({ ok: true, userId });
  } catch (e) {
    console.error("register error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
