import { NextResponse, connection } from "next/server";
import { getSiteContent } from "@/lib/server/site-content";

/** GET /api/content — public editable site text/settings, defaults merged
 *  server-side. Contains no secrets; writes live in the admin panel API. */
export async function GET() {
  await connection(); // per-request: admin edits must go live, never prerender
  return NextResponse.json(
    { ok: true, content: await getSiteContent() },
    { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } },
  );
}
