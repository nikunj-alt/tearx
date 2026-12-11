import "server-only";
import { CONTENT_DEFAULTS, mergeContent, type SiteContent } from "@/lib/site-content";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";

/** Stored content merged over defaults. Fail-soft: any error (no DB config,
 *  missing table, network) returns the built-in defaults, so builds and the
 *  public site never depend on the database being reachable. */
export async function getSiteContent(): Promise<SiteContent> {
  if (!isSupabaseServerConfigured()) return { ...CONTENT_DEFAULTS };
  try {
    const { data, error } = await getSupabaseServer().from("site_content").select("key,value");
    if (error || !data) return { ...CONTENT_DEFAULTS };
    return mergeContent(data as Array<{ key: string; value: string }>);
  } catch {
    return { ...CONTENT_DEFAULTS };
  }
}
