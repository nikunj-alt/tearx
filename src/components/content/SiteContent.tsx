"use client";

import SectionHeading from "@/components/ui/SectionHeading";
import { useSiteContent } from "@/hooks/useSiteContent";
import type { ContentKey } from "@/lib/site-content";

/** One editable string, for server pages that keep their metadata. */
export function CText({ k }: { k: ContentKey }) {
  return <>{useSiteContent()[k]}</>;
}

export function ContentHeading({ tag, title, subtitle }: {
  tag?: ContentKey; title: ContentKey; subtitle?: ContentKey;
}) {
  const c = useSiteContent();
  return (
    <SectionHeading
      tag={tag ? c[tag] : undefined}
      title={c[title]}
      subtitle={subtitle ? c[subtitle] : undefined}
    />
  );
}

/** Editable multi-paragraph body (blank line = new paragraph). */
export function ContentParagraphs({ k, className }: { k: ContentKey; className?: string }) {
  const text = useSiteContent()[k];
  if (!text.trim()) return null;
  return (
    <div className={className}>
      {text.split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => <p key={i}>{p.trim()}</p>)}
    </div>
  );
}

export function ContentEmail({ className }: { className?: string }) {
  const email = useSiteContent().contact_email;
  return <a href={`mailto:${email}`} className={className}>{email}</a>;
}

/** Editable list, one item per line. */
export function ContentLines({ k, className }: { k: ContentKey; className?: string }) {
  const items = useSiteContent()[k].split("\n").map((x) => x.trim()).filter(Boolean);
  return <ul className={className}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}
