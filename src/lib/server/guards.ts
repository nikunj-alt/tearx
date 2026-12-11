import "server-only";
import { NextResponse } from "next/server";
import { getAdminIdentity } from "@/lib/server/admin-role";

/**
 * Guard for admin-only API routes. Returns a Response when the caller isn't
 * authorized — 401 if they aren't signed in at all (Google or local
 * username/password), 403 if they are signed in but their database role
 * isn't admin — otherwise null (caller may proceed).
 */
export async function adminGuard(): Promise<NextResponse | null> {
  // A broken/unverifiable session (bad cookie, missing signing secret) is
  // "not signed in", never a 500; getAdminIdentity already fails closed.
  const identity = await getAdminIdentity().catch((e) => {
    console.error("adminGuard session error:", e);
    return null;
  });
  if (!identity?.signedIn) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }
  if (!identity.adminUserId) {
    return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
  }
  return null;
}
