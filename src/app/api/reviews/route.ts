import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { getAccountSession } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { ensureUserRow, resolveRequestUserId } from "@/lib/server/users";
import { verifyTurnstileToken } from "@/lib/server/turnstile";
import { clientIp } from "@/lib/server/rate-limit";

interface ReviewRow {
  id: string;
  user_id: string;
  product_slug: string | null;
  rating: number;
  body: string;
  approved: boolean;
  created_at: string;
}

async function displayName(userId: string): Promise<string> {
  const { data } = await getSupabaseServer()
    .from("ecobrew_users")
    .select("name")
    .eq("user_id", userId)
    .maybeSingle();
  const name = (data?.name as string | undefined)?.trim();
  return name || "TeaRX customer";
}

export async function GET(req: NextRequest) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ ok: true, reviews: [] });
  }
  const product = req.nextUrl.searchParams.get("product");
  let query = getSupabaseServer()
    .from("ecobrew_reviews")
    .select("*")
    .eq("approved", true)
    .order("created_at", { ascending: false })
    .limit(50);
  if (product) query = query.eq("product_slug", product);
  const { data, error } = await query;
  if (error) {
    // Table not migrated yet: honest empty list, never fake reviews.
    console.warn("reviews fetch unavailable:", error.message);
    return NextResponse.json({ ok: true, reviews: [] });
  }
  const reviews = await Promise.all(
    ((data ?? []) as ReviewRow[]).map(async (row) => ({
      id: row.id,
      name: await displayName(row.user_id),
      productSlug: row.product_slug,
      rating: row.rating,
      body: row.body,
      createdAt: row.created_at,
    })),
  );
  return NextResponse.json({ ok: true, reviews });
}

export async function POST(req: NextRequest) {
  try {
    if (!isSupabaseServerConfigured()) {
      return NextResponse.json({ ok: false, error: "Server is not configured." }, { status: 500 });
    }
    const account = await getAccountSession();
    const google = await getSessionUser();
    const userId = await resolveRequestUserId(account, google);
    if (!userId) {
      return NextResponse.json({ ok: false, error: "Sign in to write a review." }, { status: 401 });
    }
    const body = (await req.json().catch(() => ({}))) as {
      rating?: unknown;
      body?: unknown;
      productSlug?: unknown;
      turnstileToken?: unknown;
    };
    const verification = await verifyTurnstileToken({ secret: process.env.TURNSTILE_SECRET_KEY, token: body.turnstileToken, remoteIp: clientIp(req) });
    if (!verification.ok) {
      return NextResponse.json({ ok: false, error: "Please complete the verification, then try again." }, { status: verification.reason === "unavailable" ? 503 : 400 });
    }
    const rating = Number(body.rating);
    const text = typeof body.body === "string" ? body.body.trim() : "";
    const productSlug =
      typeof body.productSlug === "string" && /^[a-z0-9-]{1,80}$/.test(body.productSlug)
        ? body.productSlug
        : null;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ ok: false, error: "Pick a rating from 1 to 5." }, { status: 400 });
    }
    if (text.length < 3 || text.length > 1000) {
      return NextResponse.json({ ok: false, error: "Write a short review (up to 1000 characters)." }, { status: 400 });
    }
    if (account) {
      await ensureUserRow({ userId, name: account.name, email: account.email });
    }
    const { data, error } = await getSupabaseServer()
      .from("ecobrew_reviews")
      .insert([{ user_id: userId, product_slug: productSlug, rating, body: text, approved: true }])
      .select("*")
      .single();
    if (error) {
      console.error("review insert error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not save your review." }, { status: 500 });
    }
    const row = data as ReviewRow;
    return NextResponse.json({
      ok: true,
      review: {
        id: row.id,
        name: await displayName(row.user_id),
        productSlug: row.product_slug,
        rating: row.rating,
        body: row.body,
        createdAt: row.created_at,
      },
    });
  } catch (e) {
    console.error("reviews error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
