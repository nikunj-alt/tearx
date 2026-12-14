import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { getAccountSession } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { resolveRequestUserId } from "@/lib/server/users";
import { clientIp, checkRateLimit, recordRateLimitHit } from "@/lib/server/rate-limit";
import { verifyTurnstileToken } from "@/lib/server/turnstile";
import { isValidEmail } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      message?: string;
      turnstileToken?: unknown;
    };
    const name = (body.name ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const message = (body.message ?? "").trim();

    if (!name || !email || !message) {
      return NextResponse.json({ ok: false, error: "Name, email and message are required." }, { status: 400 });
    }
    if (name.length > 120 || message.length > 4000) {
      return NextResponse.json({ ok: false, error: "Name or message is too long." }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ ok: false, error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!isSupabaseServerConfigured()) {
      return NextResponse.json({ ok: false, error: "Server is not configured." }, { status: 500 });
    }

    const ip = clientIp(req);
    for (const [kind, id] of [
      ["contact", ip],
      ["contact:email", email],
    ] as const) {
      const lock = await checkRateLimit(kind, id);
      if (lock.locked) {
        return NextResponse.json(
          { ok: false, error: `Too many messages. Try again in ${lock.retryAfterSeconds}s.` },
          { status: 429 },
        );
      }
    }
    // Turnstile (contact form only), after the read-only lock check but
    // before recording any hit: a bot failing verification must not burn
    // a victim's email lockout (or its own IP budget) — only verified
    // attempts count, exactly the 5-per-10-minutes the form always had.
    // No TURNSTILE_SECRET_KEY means bypass, so deploying before the env
    // vars are set keeps the form working; a Cloudflare outage fails
    // closed with 503 instead of waving messages through.
    const verification = await verifyTurnstileToken({
      secret: process.env.TURNSTILE_SECRET_KEY,
      token: body.turnstileToken,
      remoteIp: ip,
    });
    if (!verification.ok) {
      return verification.reason === "unavailable"
        ? NextResponse.json(
            { ok: false, error: "Verification is unavailable right now. Please try again in a moment." },
            { status: 503 },
          )
        : NextResponse.json(
            { ok: false, error: "Please complete the verification, then try again." },
            { status: 400 },
          );
    }

    await recordRateLimitHit("contact", ip, { maxFailures: 5, lockoutSeconds: 600 });
    await recordRateLimitHit("contact:email", email, { maxFailures: 5, lockoutSeconds: 600 });

    const account = await getAccountSession();
    const google = await getSessionUser();
    const userId = await resolveRequestUserId(account, google);

    const { error } = await getSupabaseServer().from("ecobrew_contacts").insert([
      { user_id: userId, name, email, message },
    ]);
    if (error) {
      console.error("contact insert error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not send your message." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("contact submit error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
