/* TeaRX offline, public pages only.
 *
 * After one online visit the whole public shop — pages, product pages,
 * scripts, styles, fonts and pictures — is kept on the device, so it
 * still opens with no network. Online, the network always answers
 * first for pages and public content, so a price can never be stale
 * while there is a connection; the saved copy is only a fallback.
 *
 * Never touched, never stored: admin, sign-in and sessions, checkout,
 * orders, account pages, QR token pages, every API call except the
 * public site-text read, every non-GET request, and anything from
 * another origin (Turnstile and Supabase included). Nothing is queued
 * for replay — orders and forms simply need the network.
 */

const VERSION = "tearx-public-v1";
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;

const CORE_ROUTES = [
  "/",
  "/products",
  "/about",
  "/process",
  "/guides",
  "/journal",
  "/find-us",
  "/help",
  "/contact",
  "/cookie-policy",
];

/* Anything private, personal or token-bearing. These requests are not
   even answered by this worker. */
const PRIVATE = [
  "/admin",
  "/auth",
  "/checkout",
  "/my-orders",
  "/order-confirmation",
  "/batch",
  "/v/",
  "/api/",
];

const isPrivate = (path) =>
  PRIVATE.some((prefix) => path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`)) ||
  path === "/v";

const isPublicPage = (path) =>
  CORE_ROUTES.includes(path) || /^\/products\/[^/]+$/.test(path);

const isAsset = (path) =>
  path.startsWith("/_next/") ||
  path.startsWith("/assets/") ||
  path.startsWith("/images/") ||
  path.startsWith("/products/") && /\.(?:jpg|jpeg|png|webp|avif|svg)$/i.test(path) ||
  path === "/logo.png" ||
  path === "/favicon.ico" ||
  path === "/manifest.webmanifest";

async function put(cacheName, request, response) {
  if (!response || !response.ok) return;
  const size = Number(response.headers.get("content-length") || 0);
  if (size > 6 * 1024 * 1024) return; // nothing huge belongs in here
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
}

/* The scripts, styles and pictures a page actually references. */
function assetsIn(html) {
  const found = new Set();
  const add = (raw) => {
    try {
      const url = new URL(raw.replace(/&amp;/g, "&"), self.location.origin);
      if (url.origin === self.location.origin && isAsset(url.pathname)) {
        found.add(url.pathname + url.search);
      }
    } catch {
      /* not a URL we care about */
    }
  };
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) add(match[1]);
  for (const match of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const part of match[1].split(",")) add(part.trim().split(/\s+/)[0]);
  }
  return found;
}

async function savePage(path, assets) {
  // No cookies: the saved shell is the same public page anyone gets.
  const response = await fetch(path, { credentials: "omit" });
  if (!response.ok) return;
  const html = await response.clone().text();
  await put(PAGES, new Request(path), response);
  for (const asset of assetsIn(html)) assets.add(asset);
}

async function saveAssets(assets) {
  const queue = [...assets].slice(0, 400);
  await Promise.allSettled(
    queue.map(async (path) => {
      const cache = await caches.open(ASSETS);
      if (await cache.match(path)) return;
      const response = await fetch(path, { credentials: "omit" });
      if (!response.ok) return;
      // Fonts hide inside stylesheets.
      if (path.endsWith(".css")) {
        const css = await response.clone().text();
        const fonts = [...css.matchAll(/url\((\/[^)]+)\)/g)].map((m) => m[1]);
        await Promise.allSettled(
          fonts.filter((f) => isAsset(f)).map(async (font) => {
            const fontResponse = await fetch(font, { credentials: "omit" });
            await put(ASSETS, new Request(font), fontResponse);
          }),
        );
      }
      await put(ASSETS, new Request(path), response);
    }),
  );
}

async function precache() {
  const routes = new Set(CORE_ROUTES);
  try {
    // Product pages are database-driven, so ask the sitemap rather than
    // hardcoding slugs that an admin may rename tomorrow.
    const sitemap = await (await fetch("/sitemap.xml", { credentials: "omit" })).text();
    for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const path = new URL(match[1]).pathname || "/";
      if (isPublicPage(path)) routes.add(path);
    }
  } catch {
    /* core routes still go in */
  }
  const assets = new Set(["/logo.png", "/manifest.webmanifest"]);
  await Promise.allSettled([...routes].map((route) => savePage(route, assets)));
  await saveAssets(assets);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== PAGES && name !== ASSETS) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

/* A returning online visitor refreshes the saved shop in the background,
   so the offline copy follows new products and new builds. */
self.addEventListener("message", (event) => {
  if (event.data === "tearx-refresh-public") event.waitUntil(precache());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // The one public read: site text and settings. Network first.
  if (url.pathname === "/api/content") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          event.waitUntil(put(PAGES, new Request("/api/content"), response.clone()));
          return response;
        } catch {
          const saved = await caches.match("/api/content");
          if (saved) return saved;
          throw new Error("offline");
        }
      })(),
    );
    return;
  }

  if (isPrivate(url.pathname)) return;

  if (request.mode === "navigate" || isPublicPage(url.pathname)) {
    if (!isPublicPage(url.pathname)) return;
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (request.mode === "navigate") {
            event.waitUntil(put(PAGES, new Request(url.pathname), response.clone()));
          }
          return response;
        } catch {
          const saved = await caches.match(url.pathname);
          if (saved) return saved;
          const home = await caches.match("/");
          if (home && request.mode === "navigate") return home;
          throw new Error("offline");
        }
      })(),
    );
    return;
  }

  if (isAsset(url.pathname)) {
    // Hashed build files and pictures: saved copy first, network fills gaps.
    event.respondWith(
      (async () => {
        const saved = await caches.match(request, { ignoreVary: true });
        if (saved) return saved;
        const response = await fetch(request);
        event.waitUntil(put(ASSETS, request, response.clone()));
        return response;
      })(),
    );
  }
});
