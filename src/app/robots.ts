import type { MetadataRoute } from "next";
import { MAIN_SITE } from "@/lib/next-pack";

// Canonical public domain, not NEXT_PUBLIC_SITE_URL: that env var still
// points at a stale domain, which sent crawlers to a dead sitemap.
const SITE = MAIN_SITE;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Private/order surfaces shouldn't be crawled.
      disallow: ["/admin", "/checkout", "/api/", "/auth/"],
    },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
