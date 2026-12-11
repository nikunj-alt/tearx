import { NextResponse, connection } from "next/server";
import { isDbAdmin } from "@/lib/server/admin-role";

/**
 * GET /api/admin/auth
 * Reports whether the current requester holds a verified admin session. Admin
 * status is decided by the database role (ecobrew_users.role = 'admin'),
 * for Google and local username/password accounts alike, not by a shared
 * password. The admin UI calls this once to gate the dashboard.
 */
export async function GET() {
  await connection(); // session-dependent: never prerender/cache
  return NextResponse.json({ authed: await isDbAdmin() });
}
