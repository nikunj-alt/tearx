import "server-only";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { isDbAdmin } from "@/lib/server/admin-role";

/**
 * Guard for admin-only API routes. Returns a Response when the caller isn't
 * authorized — 401 if they aren't signed in at all, 403 if they are signed in
 * but aren't an admin (database role) — otherwise null (caller may proceed).
 */
export async function adminGuard(): Promise<NextResponse | null> {
  const session = await getSessionUser();
  if (!session?.sub) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }
  if (!(await isDbAdmin())) {
    return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
  }
  return null;
}
