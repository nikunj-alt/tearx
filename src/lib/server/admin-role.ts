import "server-only";
import { getAccountSession } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import {
  getSupabaseServer,
  isSupabaseServerConfigured,
} from "@/lib/services/supabase-server";

export interface AdminIdentity {
  /** A valid Google or local username/password session cookie is present. */
  signedIn: boolean;
  /** Database user ids proven by those sessions (both, if both are present). */
  userIds: string[];
  /** The signed-in user id whose database role is admin, if any. */
  adminUserId: string | null;
}

const GUEST: AdminIdentity = { signedIn: false, userIds: [], adminUserId: null };

/**
 * Resolve who is asking and whether the database makes them an admin.
 *
 * Admin is a database role (`ecobrew_users.role = 'admin'`), not a login
 * method: a Google session is matched by its Supabase auth id, and a local
 * username/password session (the signed httpOnly account cookie, set only
 * after a server-side password check) is matched by user_id. A local cookie
 * only counts while its row is still a password account, so it can never
 * stand in for a Google-linked row. Role is re-read from the database on
 * every request, so demotion takes effect immediately. Any missing identity
 * or downstream error means "not an admin" — access is never granted by
 * default, and password hashes are never selected here.
 */
export async function getAdminIdentity(): Promise<AdminIdentity> {
  if (!isSupabaseServerConfigured()) return GUEST;
  try {
    // Session reads inside the try: an unverifiable cookie means "not an
    // admin", never a thrown 500.
    const [account, google] = await Promise.all([
      getAccountSession().catch(() => null),
      getSessionUser().catch(() => null),
    ]);
    if (!account?.userId && !google?.sub) return GUEST;

    const db = getSupabaseServer();
    const fields = "user_id,role,supabase_auth_id";
    const [local, linked] = await Promise.all([
      account?.userId
        ? db.from("ecobrew_users").select(fields).eq("user_id", account.userId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      google?.sub
        ? db.from("ecobrew_users").select(fields).eq("supabase_auth_id", google.sub).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    // Local first, matching /api/auth/me precedence when both cookies exist.
    const rows = [
      !local.error && local.data && !local.data.supabase_auth_id ? local.data : null,
      !linked.error ? linked.data : null,
    ].filter((r): r is NonNullable<typeof r> => Boolean(r?.user_id));

    return {
      signedIn: true,
      userIds: [...new Set(rows.map((r) => String(r.user_id)))],
      adminUserId: rows.find((r) => r.role === "admin")?.user_id ?? null,
    };
  } catch {
    return GUEST;
  }
}

/** Whether the current requester is an admin, decided by the database role. */
export async function isDbAdmin(): Promise<boolean> {
  return (await getAdminIdentity()).adminUserId !== null;
}
