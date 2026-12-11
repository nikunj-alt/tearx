import "server-only";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { getSiteContent } from "@/lib/server/site-content";
import type { ContentKey, SiteContent } from "@/lib/site-content";

/**
 * SEO copy from editable site content, cached for ~60s.
 *
 * Cache Components/PPR is on (next.config), so an uncached database read in
 * generateMetadata would make every shell dynamic (or fail prerendering).
 * `use cache` keeps pages prerenderable: admin SEO edits appear within about
 * a minute of the next request, while on-page text still refreshes in ~30s
 * via /api/content. getSiteContent is fail-soft (missing config, missing
 * table or a network error all return the built-in defaults), so a build
 * with no database still succeeds with the shipped titles/descriptions.
 */
export async function seoContent(): Promise<SiteContent> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return getSiteContent();
}

export async function contentMetadata(
  title: ContentKey,
  description: ContentKey,
): Promise<Metadata> {
  const c = await seoContent();
  return { title: c[title], description: c[description] };
}
