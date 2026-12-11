import "server-only";
import { getSessionUser } from "@/lib/auth/session";
import {
  getSupabaseServer,
  isSupabaseServerConfigured,
} from "@/lib/services/supabase-server";

/**
 * Whether the current requester is an admin, decided by the database
 * (ecobrew_users.role = 'admin' for their Supabase auth id), ported from
 * StuVity's is_admin() RPC pattern. Returns false on any missing identity or
 * downstream error — admin access is never granted by default.
 */
export async function isDbAdmin(): Promise<boolean> {
  if (!isSupabaseServerConfigured()) return false;
  try {
    // Session read inside the try: an unverifiable cookie means "not an
    // admin" (false), never a thrown 500.
    const session = await getSessionUser();
    const sub = session?.sub;
    if (!sub) return false;
    const { data, error } = await getSupabaseServer().rpc("is_admin", {
      p_uid: sub,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}
