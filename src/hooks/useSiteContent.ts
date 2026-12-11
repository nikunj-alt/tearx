"use client";

import { useEffect, useState } from "react";
import { CONTENT_DEFAULTS, mergeContent, type SiteContent } from "@/lib/site-content";

let cached: SiteContent | null = null;
let inflight: Promise<SiteContent> | null = null;

function load(): Promise<SiteContent> {
  if (cached) return Promise.resolve(cached);
  inflight ??= fetch("/api/content")
    .then((r) => r.json())
    .then((d: { content?: Record<string, string> }) => {
      cached = mergeContent(
        Object.entries(d.content ?? {}).map(([key, value]) => ({ key, value })),
      );
      return cached;
    })
    .catch(() => ({ ...CONTENT_DEFAULTS }));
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
