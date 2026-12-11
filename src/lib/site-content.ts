import { CONTACT_EMAIL, INSTAGRAM_HANDLE, INSTAGRAM_URL, SITE_NAME } from "./constants.ts";

/**
 * Editable site content + store settings (admin panel → Site content /
 * Settings). Stored as key-value rows in `site_content`; every key has a
 * built-in default equal to the text the site shipped with, so a missing
 * row, an empty value, or an unreachable database always falls back to the
 * current site. Only keys listed here can be saved (server-enforced).
 */
export const CONTENT_DEFAULTS = {
  // Store settings
  store_name: SITE_NAME,
  contact_email: CONTACT_EMAIL,
  instagram_handle: INSTAGRAM_HANDLE,
  instagram_url: INSTAGRAM_URL,
  cod_enabled: "true",
  // Home hero
  hero_eyebrow: "TOOLS & ADVISORY FOR EVERY CIRCULAR DECISION",
  hero_title: "GROW",
  hero_title_accent: "SMARTER",
  hero_subtitle:
    "Used tea leaves upcycled into handcrafted pen stands, stationery, and decor. An independent circular-economy brand converting urban chai waste into durable goods.",
  hero_cta_primary: "Shop the Range",
  hero_cta_secondary: "The 7-Step Method",
  tagline: "CIRCULAR GOODS",
  // About
  about_tag: "Our story",
  about_title: "The idea behind TeaRX",
  about_subtitle:
    "We're a small team building TeaRX around one idea: waste tea leaves are a resource, not rubbish.",
  about_heading: "Where it started",
  about_body:
    "Every day, millions of cups of chai are drunk in India. After the last sip, the used tea leaves — chaipatti — are almost always thrown away. That's a lot of organic waste going nowhere.\n\nIn our project, we collect that chaipatti and give it a second life. Through cleaning, drying, and pressing the leaves with natural binders, we shape them into things people actually use: pen stands, stationery, and decor.\n\nTeaRX is our brand for this idea — proof that a household waste stream can become a small, useful product line.",
  // Process
  process_tag: "The method",
  process_title: "Seven steps, leaf to product",
  process_subtitle:
    "Every TeaRX piece starts in a used chai glass and ends as something useful. Here is the whole route.",
  // Help
  help_title: "How can we help?",
  help_subtitle: "Orders, delivery, and product questions.",
  help_note: "",
  // Footer
  footer_blurb:
    "An independent home & desk goods brand transforming urban chai waste streams into heirloom sustainable crafts and circular products.",
  footer_badge: "100% Upcycled • Zero Plastic",
  footer_promise_title: "The Circular Promise",
  footer_promise:
    "Every single piece is bonded exclusively with natural plant-based binders and cured under natural sunlight. Returns to the earth within 90 days of composting.",
  footer_location: "Indore, Madhya Pradesh, India",
  footer_copyright: "© 2026 TeaRX. All rights reserved.",
} as const;

export type ContentKey = keyof typeof CONTENT_DEFAULTS;
export type SiteContent = Record<ContentKey, string>;

export const CONTENT_KEYS = Object.keys(CONTENT_DEFAULTS) as ContentKey[];

/** Labels + grouping for the admin editor. `long` renders a textarea. */
export const CONTENT_FIELDS: Array<{
  key: ContentKey;
  label: string;
  group: "Home hero" | "About" | "Process" | "Help" | "Footer" | "Settings";
  long?: boolean;
}> = [
  { key: "hero_eyebrow", label: "Hero eyebrow", group: "Home hero" },
  { key: "hero_title", label: "Hero title", group: "Home hero" },
  { key: "hero_title_accent", label: "Hero title (gold italic)", group: "Home hero" },
  { key: "hero_subtitle", label: "Hero subtitle", group: "Home hero", long: true },
  { key: "hero_cta_primary", label: "Primary button", group: "Home hero" },
  { key: "hero_cta_secondary", label: "Secondary button", group: "Home hero" },
  { key: "tagline", label: "Tagline (footer banner)", group: "Home hero" },
  { key: "about_tag", label: "Tag", group: "About" },
  { key: "about_title", label: "Title", group: "About" },
  { key: "about_subtitle", label: "Subtitle", group: "About", long: true },
  { key: "about_heading", label: "Story heading", group: "About" },
  { key: "about_body", label: "Story body (blank line = new paragraph)", group: "About", long: true },
  { key: "process_tag", label: "Tag", group: "Process" },
  { key: "process_title", label: "Title", group: "Process" },
  { key: "process_subtitle", label: "Subtitle", group: "Process", long: true },
  { key: "help_title", label: "Title", group: "Help" },
  { key: "help_subtitle", label: "Subtitle", group: "Help", long: true },
  { key: "help_note", label: "Extra help note (optional)", group: "Help", long: true },
  { key: "footer_blurb", label: "Blurb", group: "Footer", long: true },
  { key: "footer_badge", label: "Badge line", group: "Footer" },
  { key: "footer_promise_title", label: "Promise title", group: "Footer" },
  { key: "footer_promise", label: "Promise text", group: "Footer", long: true },
  { key: "footer_location", label: "Location", group: "Footer" },
  { key: "footer_copyright", label: "Copyright line", group: "Footer" },
  { key: "store_name", label: "Store name", group: "Settings" },
  { key: "contact_email", label: "Contact email", group: "Settings" },
  { key: "instagram_handle", label: "Instagram handle", group: "Settings" },
  { key: "instagram_url", label: "Instagram URL", group: "Settings" },
];

/** Merge stored rows over defaults; unknown keys and blanks are ignored
 *  (except help_note, which may legitimately be empty). */
export function mergeContent(rows: Array<{ key: string; value: string }>): SiteContent {
  const out: SiteContent = { ...CONTENT_DEFAULTS };
  for (const row of rows) {
    if (!(row.key in CONTENT_DEFAULTS) || typeof row.value !== "string") continue;
    const key = row.key as ContentKey;
    if (row.value.trim() === "" && key !== "help_note") continue;
    out[key] = row.value;
  }
  return out;
}

/** Long (textarea) fields keep their line breaks on save; every other field
 *  is single-line, so runs of whitespace collapse to one space. Derived from
 *  CONTENT_FIELDS so the editor and the server can never disagree. */
export const LONG_CONTENT_KEYS: readonly ContentKey[] = CONTENT_FIELDS
  .filter((f) => f.long)
  .map((f) => f.key);

export function normalizeContentValue(key: ContentKey, value: string): string {
  return LONG_CONTENT_KEYS.includes(key)
    ? value.trim()
    : value.trim().replace(/\s+/g, " ");
}

/** Human name for a content key, for admin-facing error messages
 *  (e.g. "Home hero — Hero subtitle" instead of "hero_subtitle"). */
export function contentFieldLabel(key: string): string {
  if (key === "cod_enabled") return "Settings — Cash on delivery";
  const field = CONTENT_FIELDS.find((f) => f.key === key);
  return field ? `${field.group} — ${field.label}` : key;
}
