import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  CATEGORY_CONTENT_KEYS, CONTENT_DEFAULTS, CONTENT_EDITOR_GROUPS, CONTENT_FIELDS,
  CONTENT_KEYS, LONG_CONTENT_KEYS, NAV_CONTENT_KEYS, RULE_CONTENT_KEYS,
  categoryLabel, contentFieldLabel, mergeContent, normalizeContentValue, processStepsFrom,
  type ContentKey,
} from "../src/lib/site-content.ts";
import { HOME_STATS, NAV_LINKS } from "../src/lib/constants.ts";
import { processSteps } from "../src/lib/data/process.ts";
import { JOURNAL_POSTS } from "../src/lib/data/journal.ts";
import { categoryLabels } from "../src/lib/data/products.ts";

test("every key fits the DB constraint and is editable exactly once", () => {
  for (const key of CONTENT_KEYS) {
    assert.match(key, /^[a-z0-9_]{1,64}$/, key);
    assert.ok(CONTENT_DEFAULTS[key].length <= 8000, key);
  }
  const fieldKeys = CONTENT_FIELDS.map((f) => f.key);
  assert.equal(new Set(fieldKeys).size, fieldKeys.length, "duplicate editor field");
  // Text fields + dedicated rule controls cover all keys, with no overlap.
  assert.deepEqual([...fieldKeys, ...RULE_CONTENT_KEYS].sort(), [...CONTENT_KEYS].sort());
  for (const f of CONTENT_FIELDS) {
    assert.ok(f.label.trim(), f.key);
    assert.ok(f.group === "Settings" || (CONTENT_EDITOR_GROUPS as readonly string[]).includes(f.group), f.key);
  }
  for (const g of CONTENT_EDITOR_GROUPS) assert.ok(CONTENT_FIELDS.some((f) => f.group === g), g);
});

test("defaults are the exact shipped nav/stats/process/journal/category text", () => {
  for (const link of NAV_LINKS) assert.equal(CONTENT_DEFAULTS[NAV_CONTENT_KEYS[link.href]], link.label);
  HOME_STATS.forEach((s, i) => {
    assert.equal(CONTENT_DEFAULTS[`home_stat_${i + 1}_value` as ContentKey], s.value);
    assert.equal(CONTENT_DEFAULTS[`home_stat_${i + 1}_label` as ContentKey], s.label);
  });
  assert.deepEqual(processStepsFrom({ ...CONTENT_DEFAULTS }), processSteps);
  JOURNAL_POSTS.forEach((post, i) => {
    const n = i + 1;
    assert.equal(CONTENT_DEFAULTS[`journal_${n}_tag` as ContentKey], post.tag);
    assert.equal(CONTENT_DEFAULTS[`journal_${n}_title` as ContentKey], post.title);
    assert.equal(CONTENT_DEFAULTS[`journal_${n}_excerpt` as ContentKey], post.excerpt);
    assert.equal(CONTENT_DEFAULTS[`journal_${n}_body` as ContentKey], post.body.join("\n\n"));
  });
  for (const [slug, label] of Object.entries(categoryLabels)) {
    assert.equal(CONTENT_DEFAULTS[CATEGORY_CONTENT_KEYS[slug]], label);
    assert.equal(categoryLabel({ ...CONTENT_DEFAULTS }, slug, "x"), label);
  }
  assert.equal(categoryLabel({ ...CONTENT_DEFAULTS }, "unknown", "x"), "x");
});

test("SEO defaults preserve shipped and inherited metadata", () => {
  assert.equal(CONTENT_DEFAULTS.seo_home_title, "TeaRX — Used tea leaves make useful things");
  assert.equal(CONTENT_DEFAULTS.seo_shop_title, "Shop — TeaRX");
  assert.equal(CONTENT_DEFAULTS.seo_checkout_description, "Simulated checkout for TeaRX products.");
  assert.equal(CONTENT_DEFAULTS.seo_product_suffix, "— TeaRX");
  // Contact/find-us had none of their own; guides/journal/help had no description.
  for (const k of ["seo_contact_title", "seo_find_us_title"] as ContentKey[])
    assert.equal(CONTENT_DEFAULTS[k], CONTENT_DEFAULTS.seo_home_title);
  for (const k of ["seo_guides_description", "seo_journal_description", "seo_help_description", "seo_contact_description", "seo_find_us_description"] as ContentKey[])
    assert.equal(CONTENT_DEFAULTS[k], CONTENT_DEFAULTS.seo_home_description);
  for (const k of CONTENT_KEYS.filter((k) => k.startsWith("seo_"))) assert.ok(CONTENT_DEFAULTS[k].trim(), k);
});

test("long copy keeps line breaks; rule keys have human labels; blanks fall back", () => {
  for (const k of ["journal_1_body", "cookie_dont_items", "process_step_1_body", "guide_1_body"] as ContentKey[])
    assert.ok(LONG_CONTENT_KEYS.includes(k), k);
  assert.equal(normalizeContentValue("cookie_dont_items", " a\nb "), "a\nb");
  assert.equal(normalizeContentValue("nav_home", "  My   Home "), "My Home");
  for (const k of RULE_CONTENT_KEYS) assert.match(contentFieldLabel(k), /^Settings — /);
  const merged = mergeContent([
    { key: "nav_home", value: "  " }, { key: "guide_1_title", value: "Edited" },
    { key: "nope", value: "x" },
  ]);
  assert.equal(merged.nav_home, "Home");
  assert.equal(merged.guide_1_title, "Edited");
});

test("no content key is dead: each is read outside site-content (or via a key family)", () => {
  const files: string[] = [];
  const walk = (dir: string) => readdirSync(dir).forEach((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(p) && !p.endsWith("lib/site-content.ts")) files.push(readFileSync(p, "utf8"));
  });
  walk("src");
  const code = files.join("\n");
  // Indexed families are read with template keys, e.g. `guide_${n}_title`.
  const families = [...code.matchAll(/`([a-z0-9_]*)\$\{[^}]+\}([a-z0-9_]*)`/g)]
    .map((m) => new RegExp(`^${m[1]}[0-9]+${m[2]}$`));
  const dead = CONTENT_KEYS.filter((k) =>
    !code.includes(k) && !families.some((r) => r.test(k))
    // nav/category labels are reached through the maps in site-content
    && !Object.values(NAV_CONTENT_KEYS).includes(k)
    && !Object.values(CATEGORY_CONTENT_KEYS).includes(k)
    // process steps via processStepsFrom
    && !/^process_step_\d_/.test(k)
    // the price range is derived from the live catalogue, so the editable
    // value is kept only for the admin/DB record and never rendered
    && k !== "home_stat_3_value");
  assert.deepEqual(dead, []);
});

test("public copy matches the approved deck recipe and scale", () => {
  const all = Object.values(CONTENT_DEFAULTS).join("\n").toLowerCase();
  for (const banned of ["turmeric", "cornflour", "cardboard", "lemon-peel", "beeswax", "10,000+", "1,200+", "90 days", "30 days", "hydraulic"])
    assert.ok(!all.includes(banned), banned);
  assert.equal(CONTENT_DEFAULTS.home_stat_1_value, "4");
  assert.equal(CONTENT_DEFAULTS.home_stat_2_value, "10–15");
  assert.equal(CONTENT_DEFAULTS.home_stat_3_value, "₹25–₹199");
  assert.match(CONTENT_DEFAULTS.process_step_3_body, /chai patti, rice flour and neem/);
  assert.match(CONTENT_DEFAULTS.process_step_6_body, /gond/);
  assert.match(CONTENT_DEFAULTS.footer_promise, /subject to testing/);
});

test("homepage leads with the deck line, shop first, no weather/chapters", () => {
  assert.equal(`${CONTENT_DEFAULTS.hero_title} ${CONTENT_DEFAULTS.hero_title_accent}`, "Turning Chai Waste Into Worth");
  const all = Object.values(CONTENT_DEFAULTS).join("\n");
  for (const banned of ["GROW", "SMARTER", "TOOLS & ADVISORY", "Circular Modules", "Chapter 1", "Chapter 2", "Chapter 3", "advisory"])
    assert.ok(!all.includes(banned), banned);
  assert.ok(!("home_weather_wet" in CONTENT_DEFAULTS) && !("hero_with_label" in CONTENT_DEFAULTS));
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.ok(!page.toLowerCase().includes("weather"));
  assert.ok(page.indexOf("Featured Products Grid") < page.indexOf("Stats Bar"), "featured first after hero");
  assert.match(page, /cod_enabled/);
  const chrome = readFileSync("src/components/layout/StorefrontChrome.tsx", "utf8");
  assert.ok(!chrome.includes("fallback={<main className=\"flex-1\">{children}"), "fallback must not duplicate children");
  const reviews = readFileSync("src/components/reviews/ReviewsSection.tsx", "utf8");
  assert.match(reviews, /reviews\.length < 3/);
});

test("ingredients card is deck-true, accessible, and the hero is not full-height", () => {
  assert.equal(CONTENT_DEFAULTS.home_ingredient_1_sourcing, "Collected from local tea vendors, restaurants and school canteens");
  assert.equal(CONTENT_DEFAULTS.home_ingredient_2_sourcing, "Purchased");
  assert.equal(CONTENT_DEFAULTS.home_ingredient_3_sourcing, "Collected locally");
  assert.match(CONTENT_DEFAULTS.home_ingredient_4_role, /after moulding and drying/);
  const card = Object.entries(CONTENT_DEFAULTS)
    .filter(([k]) => k.startsWith("home_ingredient")).map(([, v]) => v).join("\n").toLowerCase();
  // The deck has no grams-per-cup figures, so no calculator maths or new claims.
  for (const banned of ["gram", "antibacterial", "compost", "100%", "per cup"])
    assert.ok(!card.includes(banned), banned);
  const feature = readFileSync("src/components/home/IngredientsFeature.tsx", "utf8");
  for (const need of ['role="tablist"', 'role="tab"', 'role="tabpanel"', "aria-selected", "ArrowRight", "min-h-11"])
    assert.ok(feature.includes(need), need);
  assert.ok(!feature.toLowerCase().includes("fetch("), "no live data");
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.ok(page.includes("<IngredientsFeature"), "card is on the homepage");
  assert.ok(!page.includes("min-h-[92vh]"), "hero must not force a near-empty viewport");
});

test("404 is the 3D chai scene with Nikunj's exact headline", () => {
  assert.equal(CONTENT_DEFAULTS.not_found_title, "THIS PAGE HAS RIPENED OVER TIME LIKE TEA LEAVES");
  const page = readFileSync("src/app/not-found.tsx", "utf8");
  assert.match(page, /ChaiScene/);
  assert.match(page, /404/);
  assert.match(page, /href="\/products"/);
  const scene = readFileSync("src/components/not-found/ChaiScene.tsx", "utf8");
  assert.match(scene, /await import\("three"\)/, "three loads only on the 404");
  for (const need of ["prefers-reduced-motion", "visibilitychange", "gravity", "POOL_Y", "pointermove"])
    assert.ok(scene.includes(need), need);
});

test("first paint is the live catalogue, never a hardcoded list", async () => {
  const { products } = await import("../src/lib/data/products.ts");
  // Snapshot of ECOBREW public.ecobrew_products, 2026-12-13.
  assert.deepEqual(
    Object.fromEntries(products.map((p) => [p.slug, p.price])),
    {
      "leaf-pen-stand": 49, "leaf-coaster-set": 99, "spoon-bookmark": 25,
      "leaf-notebook": 199, "wall-leaf-tile": 39, "tea-soil-pots": 39,
    },
  );
  const provider = readFileSync("src/components/product/ProductCatalogProvider.tsx", "utf8");
  assert.ok(!provider.includes("data/products"), "provider must not seed static data");
  assert.match(provider, /initialProducts/);
  const service = readFileSync("src/lib/services/products.ts", "utf8");
  assert.ok(!/return staticProducts/.test(service), "no static fetch fallback");
  assert.match(readFileSync("src/app/layout.tsx", "utf8"), /getInitialProducts/);
  assert.match(readFileSync("src/lib/server/products.ts", "utf8"), /ecobrew_products/);
  for (const f of ["src/app/page.tsx", "src/lib/site-content.ts", "src/lib/data/products.ts"]) {
    const t = readFileSync(f, "utf8");
    assert.ok(!t.includes("tea-cup-organiser") && !t.includes("₹25–₹50"), f);
  }
});
