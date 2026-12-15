import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const idb = readFileSync(new URL("../src/lib/offline-catalogue.ts", import.meta.url), "utf8");

test("offline worker refuses private surfaces and non-GET requests", () => {
  for (const prefix of ["/admin", "/auth", "/checkout", "/my-orders", "/order-confirmation", "/batch", "/api/"]) {
    assert.ok(sw.includes(`"${prefix}"`), prefix);
  }
  assert.ok(sw.includes('request.method !== "GET"'));
  assert.ok(sw.includes("url.origin !== self.location.origin"));
  assert.ok(sw.includes("if (isPrivate(url.pathname)) return;"));
  // The single public API read, and no replay queue of any kind.
  assert.ok(sw.includes('url.pathname === "/api/content"'));
  assert.ok(!/\bsync\b|BackgroundSync|replay\(/i.test(sw.replace(/Nothing is queued[\s\S]*?network\./, "")));
});

test("offline pages are network-first with versioned caches", () => {
  assert.ok(sw.includes('const VERSION = "tearx-public-v1"'));
  assert.ok(sw.includes("caches.delete(name)"));
  assert.ok(sw.includes('credentials: "omit"'));
  // Fetch is attempted before any saved page is served.
  const handler = sw.slice(sw.indexOf('request.mode === "navigate"'));
  assert.ok(handler.indexOf("await fetch(request)") < handler.indexOf("caches.match(url.pathname)"));
});

test("indexeddb holds only the versioned public catalogue", () => {
  assert.ok(idb.includes('const DATABASE = "tearx-public"'));
  assert.ok(idb.includes("const SCHEMA = 1"));
  assert.ok(!/order|session|token|password|admin/i.test(idb.replace(/No account[\s\S]*?database\./, "")));
});
