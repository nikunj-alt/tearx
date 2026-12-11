"use client";

import { useEffect, useState } from "react";
import { CONTENT_DEFAULTS, mergeContent, type SiteContent } from "@/lib/site-content";

/** How long a fetched copy is reused before a mount revalidates it, so an
 *  admin edit shows up within ~30s without refetching on every render. */
const TTL_MS = 30_000;

let cached: SiteContent | null = null;
let cachedAt = 0;
let inflight: Promise<SiteContent> | null = null;

function load(): Promise<SiteContent> {
  if (cached && Date.now() - cachedAt < TTL_MS) return Promise.resolve(cached);
  inflight ??= (async () => {
    try {
      const r = await fetch("/api/content");
      if (!r.ok) throw new Error(`content ${r.status}`);
      const d = (await r.json()) as { content?: Record<string, string> };
      if (!d.content || typeof d.content !== "object") throw new Error("bad content");
      cached = mergeContent(
        Object.entries(d.content).map(([key, value]) => ({ key, value })),
      );
      cachedAt = Date.now();
      return cached;
    } catch {
      // Never cache a failure (cachedAt stays stale, so the next mount
      // retries); keep showing the last good copy, or the defaults.
      return cached ?? { ...CONTENT_DEFAULTS };
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Editable site content; renders built-in defaults first, then swaps in
 *  admin-edited text. Never blocks or breaks the page. */
export function useSiteContent(): SiteContent {
  const [content, setContent] = useState<SiteContent>(cached ?? { ...CONTENT_DEFAULTS });
  useEffect(() => {
    let live = true;
    load().then((c) => { if (live) setContent(c); });
    return () => { live = false; };
  }, []);
  return content;
}
