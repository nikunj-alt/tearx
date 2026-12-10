import "server-only";
import { randomUUID } from "node:crypto";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";
import { hashPassword } from "@/lib/auth/passwords";

/**
 * Identity resolution for ecobrew_users.
 *
 * Google users are keyed by their Supabase Auth id (`supabase_auth_id`,
 * unique-indexed), NEVER by an email-derived user_id: alice@gmail.com and
 * alice@company.com are different people and must not share orders/profile.
 * A brand-new Google identity gets a deterministic `g_<auth-id>` user_id
 * that cannot collide with a local username (registration rejects `g_`
 * prefixes). An existing row already linked to the auth id keeps its
 * original user_id, so existing Google users keep their orders and admin
 * role. Rows are never merged based on email.
 */

export function googleUserId(supabaseAuthId: string): string {
  return `g_${supabaseAuthId.replace(/-/g, "").toLowerCase()}`;
}

async function findUserIdByAuthId(supabaseAuthId: string): Promise<string | null> {
  const { data, error } = await getSupabaseServer()
    .from("ecobrew_users")
    .select("user_id")
    .eq("supabase_auth_id", supabaseAuthId)
    .maybeSingle();
  if (error) throw new Error(`identity lookup failed: ${error.message}`);
  return (data?.user_id as string | undefined) ?? null;
}

/**
 * Ensure the ecobrew_users row for a Google identity exists and return its
 * user_id, or null when the database is unavailable/misconfigured (callers
 * must fail closed rather than inventing an identity).
 */
export async function ensureGoogleUserRow(input: {
  supabaseAuthId: string;
  name?: string;
  email?: string;
}): Promise<string | null> {
  if (!isSupabaseServerConfigured() || !input.supabaseAuthId) return null;
  try {
    const existing = await findUserIdByAuthId(input.supabaseAuthId);
    if (existing) return existing;

    const userId = googleUserId(input.supabaseAuthId);
    const { error } = await getSupabaseServer()
      .from("ecobrew_users")
      .insert([
        {
          user_id: userId,
          // Random unguessable hash: this row can never be used via password login.
          password: await hashPassword(randomUUID() + randomUUID()),
          name: input.name ?? "",
          email: (input.email ?? "").toLowerCase(),
          supabase_auth_id: input.supabaseAuthId,
        },
      ]);
    if (!error) return userId;
    if (error.code === "23505") {
      // Concurrent first sign-in, or the deterministic id was taken by an
      // unrelated row. Only trust the row linked to this auth id.
      return await findUserIdByAuthId(input.supabaseAuthId);
    }
    console.error("ensureGoogleUserRow insert failed:", error.message);
    return null;
  } catch (e) {
    console.error("ensureGoogleUserRow failed:", e);
    return null;
  }
}

/**
 * Resolve the account user_id for a Google session, ignoring whatever
 * userId an older cookie carries (pre-fix cookies held email-derived ids
 * that could collide). Returns null when it cannot be verified.
 */
export async function resolveGoogleUserId(session: {
  sub: string;
  name?: string;
  email?: string;
}): Promise<string | null> {
  if (!session.sub) return null;
  return ensureGoogleUserRow({
    supabaseAuthId: session.sub,
    name: session.name,
    email: session.email,
  });
}

/**
 * Ensure an ecobrew_users row exists for a local account id (FK target for
 * orders). Never overwrites an existing row and never links a Google
 * identity — that is ensureGoogleUserRow's job.
 */
export async function ensureUserRow(input: {
  userId: string;
  name?: string;
  email?: string;
}): Promise<boolean> {
  if (!isSupabaseServerConfigured() || !input.userId) return false;
  try {
    const { error } = await getSupabaseServer()
      .from("ecobrew_users")
      .upsert(
        {
          user_id: input.userId,
          password: await hashPassword(randomUUID() + randomUUID()),
          name: input.name ?? "",
          email: (input.email ?? "").toLowerCase(),
        },
        { onConflict: "user_id", ignoreDuplicates: true },
      );
    return !error;
  } catch {
    return false;
  }
}

/**
 * Resolve the ecobrew_users user_id for the current request from whichever
 * server-verified session is present. Local account cookie wins (as
 * before); Google sessions are resolved by auth id, ignoring any
 * email-derived userId in older cookies.
 */
export async function resolveRequestUserId(
  account: { userId: string } | null,
  google: { sub: string; name?: string; email?: string } | null,
): Promise<string | null> {
  if (account?.userId) return account.userId;
  if (google?.sub) return resolveGoogleUserId(google);
  return null;
}
