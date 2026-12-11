import { NextResponse, connection } from "next/server";
import { getSiteContent } from "@/lib/server/site-content";

/** GET /api/content — public editable site text/settings, defaults merged
 *  server-side. Contains no secrets; writes live in the admin panel API. */
export async function GET() {
  await connection(); // per-request: admin edits must go live, never prerender
  return NextResponse.json(
    { ok: true, content: await getSiteContent() },
    // no-store on purpose: the client already caches for ~30s
    // (useSiteContent), so an HTTP/CDN cache here would only stack a second
    // staleness window on top and delay admin edits. The DB cost is at most
    // one tiny key-value read per client per TTL window.
    { headers: { "Cache-Control": "no-store" } },
  );
}
