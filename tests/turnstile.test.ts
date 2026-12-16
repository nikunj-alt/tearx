import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  TURNSTILE_SITEVERIFY_URL,
  verifyTurnstileToken,
} from "../src/lib/server/turnstile.ts";

// Fake values only — no real keys anywhere near the tests.
const SECRET = "test-turnstile-secret";

interface Call {
  url: string;
  body: Record<string, string>;
}

function stubFetch(
  respond: () => { ok: boolean; json: () => Promise<unknown> },
  calls: Call[] = [],
) {
  return async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) as Record<string, string> });
    return respond();
  };
}

const json = (data: unknown, ok = true) => () => ({
  ok,
  json: async () => data,
});

test("turnstile bypasses when no secret is configured", async () => {
  const calls: Call[] = [];
  for (const secret of [undefined, "", "   "]) {
    assert.deepEqual(
      await verifyTurnstileToken({ secret, token: undefined, fetchImpl: stubFetch(json({}), calls) }),
      { ok: true, bypassed: true },
    );
  }
  assert.equal(calls.length, 0); // deploy-before-env never calls Cloudflare
});

test("turnstile rejects missing or oversized tokens without a call", async () => {
  const calls: Call[] = [];
  const fetchImpl = stubFetch(json({ success: true }), calls);
  for (const token of [undefined, null, "", "   ", 123, {}, ["x"]]) {
    assert.deepEqual(
      await verifyTurnstileToken({ secret: SECRET, token, fetchImpl }),
      { ok: false, reason: "missing" },
    );
  }
  assert.deepEqual(
    await verifyTurnstileToken({ secret: SECRET, token: "x".repeat(2049), fetchImpl }),
    { ok: false, reason: "invalid" },
  );
  assert.equal(calls.length, 0);
});

test("turnstile passes only explicit success and sends the right body", async () => {
  const calls: Call[] = [];
  assert.deepEqual(
    await verifyTurnstileToken({
      secret: SECRET,
      token: "tok-1",
      remoteIp: "203.0.113.7",
      fetchImpl: stubFetch(json({ success: true }), calls),
    }),
    { ok: true, bypassed: false },
  );
  assert.equal(calls[0].url, TURNSTILE_SITEVERIFY_URL);
  assert.deepEqual(calls[0].body, { secret: SECRET, response: "tok-1", remoteip: "203.0.113.7" });

  // No platform IP -> no remoteip field at all.
  const noIp: Call[] = [];
  await verifyTurnstileToken({
    secret: SECRET, token: "tok-2", remoteIp: "unknown",
    fetchImpl: stubFetch(json({ success: true }), noIp),
  });
  assert.ok(!("remoteip" in noIp[0].body));

  const cases: { data: unknown; ok: boolean }[] = [
    { data: { success: false }, ok: false },
    { data: { success: "true" }, ok: false },
    { data: { success: 1 }, ok: false },
    { data: {}, ok: false },
    { data: { success: true, extra: 1 }, ok: true },
  ];
  for (const { data, ok } of cases) {
    const result = await verifyTurnstileToken({
      secret: SECRET, token: "tok", fetchImpl: stubFetch(json(data)),
    });
    assert.equal(result.ok, ok, JSON.stringify(data));
    if (!result.ok) assert.equal(result.reason, "invalid");
  }
});

test("turnstile outage fails closed: non-200, bad body, throw, timeout", async () => {
  const unavailable = { ok: false, reason: "unavailable" };
  assert.deepEqual(
    await verifyTurnstileToken({ secret: SECRET, token: "t", fetchImpl: stubFetch(json({ success: true }, false)) }),
    unavailable,
  );
  for (const respond of [
    () => ({ ok: true, json: async () => { throw new Error("bad json"); } }),
    json(null),
    json("success"),
  ]) {
    assert.deepEqual(
      await verifyTurnstileToken({ secret: SECRET, token: "t", fetchImpl: stubFetch(respond) }),
      unavailable,
    );
  }
  assert.deepEqual(
    await verifyTurnstileToken({
      secret: SECRET, token: "t",
      fetchImpl: async () => { throw new Error("network down"); },
    }),
    unavailable,
  );
  // Bounded timeout: a fetch that only settles on abort must not hang.
  assert.deepEqual(
    await verifyTurnstileToken({
      secret: SECRET, token: "t", timeoutMs: 10,
      fetchImpl: (_url: string, init: { signal: AbortSignal }) =>
        new Promise<{ ok: boolean; json: () => Promise<unknown> }>((_resolve, reject) => {
          init.signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    }),
    unavailable,
  );
});

test("turnstile covers contact/auth/checkout/reviews, secret server-only, no hostname", () => {
  const srcRoot = new URL("../src/", import.meta.url);
  const files = (readdirSync(srcRoot, { recursive: true }) as string[])
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .filter((f) => /turnstile/i.test(readFileSync(new URL(f, srcRoot), "utf8")))
    .sort();
  assert.deepEqual(files, [
    "app/api/auth/login/route.ts",
    "app/api/auth/register/route.ts",
    "app/api/checkout/route.ts",
    "app/api/contact/route.ts",
    "app/api/reviews/route.ts",
    "app/contact/ContactPageClient.tsx",
    "app/contact/TurnstileWidget.tsx",
    "app/contact/page.tsx",
    "app/layout.tsx",
    "components/auth/AccountModal.tsx",
    "components/checkout/CheckoutSteps.tsx",
    "components/reviews/ReviewsSection.tsx",
    "components/security/TurnstileProvider.tsx",
    "components/security/TurnstileWidget.tsx",
    "lib/server/turnstile.ts",
    "lib/services/checkout.ts",
  ]);
  for (const routePath of ["../src/app/api/auth/login/route.ts","../src/app/api/auth/register/route.ts","../src/app/api/checkout/route.ts","../src/app/api/reviews/route.ts"]) {
    const src = readFileSync(new URL(routePath, import.meta.url), "utf8");
    assert.ok(src.includes("verifyTurnstileToken({ secret: process.env.TURNSTILE_SECRET_KEY"), routePath);
    assert.ok(src.includes('verification.reason === "unavailable"'), routePath);
  }

  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const route = read("../src/app/api/contact/route.ts");
  const page = read("../src/app/contact/page.tsx");
  const client = read("../src/app/contact/ContactPageClient.tsx");
  const widget = read("../src/components/security/TurnstileWidget.tsx");
  const lib = read("../src/lib/server/turnstile.ts");

  // Secret is read in the route alone; site key in the server page alone.
  assert.ok(route.includes("process.env.TURNSTILE_SECRET_KEY"));
  assert.ok(page.includes("process.env.TURNSTILE_SITE_KEY"));
  for (const src of [client, widget]) {
    assert.ok(!src.includes("TURNSTILE_SECRET_KEY"));
    assert.ok(!src.includes("process.env"));
  }
  assert.ok(!page.includes('"use client"'));
  // Same repo, second Vercel project too: nothing pins a hostname.
  for (const src of [route, page, client, widget, lib]) {
    assert.ok(!src.includes("tearx.vercel.app") && !src.includes("ecobrew-six"));
  }
  assert.ok(!lib.includes("hostname ===") && !lib.includes("data.hostname"));

  // Order: read-only lock check, then verify, then record hits — a failed
  // verification burns nobody's rate-limit budget. Limits unchanged.
  assert.ok(route.indexOf("checkRateLimit(kind, id)") < route.indexOf("verifyTurnstileToken({"));
  assert.ok(route.indexOf("verifyTurnstileToken({") < route.indexOf("recordRateLimitHit("));
  assert.equal(route.match(/maxFailures: 5, lockoutSeconds: 600/g)?.length, 2);
  assert.ok(route.includes('verification.reason === "unavailable"') && route.includes("status: 503"));

  // Client: explicit render with a retained id, reset, and no POST
  // without a token when configured.
  assert.ok(widget.includes("render=explicit"));
  assert.ok(widget.includes("widgetIdRef.current = window.turnstile.render"));
  assert.ok(widget.includes("window.turnstile.reset(widgetIdRef.current)"));
  assert.ok(client.indexOf("if (turnstileSiteKey && !turnstileToken)") < client.indexOf('fetch("/api/contact"'));
  assert.ok((client.match(/resetTurnstile\(\);/g) || []).length >= 4);
  assert.ok(client.includes("{turnstileSiteKey && (")); // unset -> no widget
});

test("CSP allows Turnstile in script/frame/connect only", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  // Dev script, prod script, connect, frame — and nowhere else.
  assert.equal(config.match(/https:\/\/challenges\.cloudflare\.com/g)?.length, 4);
  assert.ok(config.includes(
    `"script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com"`,
  ));
  assert.ok(config.includes(
    `"connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com"`,
  ));
  assert.ok(config.includes(
    `"frame-src https://accounts.google.com https://*.google.com https://challenges.cloudflare.com"`,
  ));
  // No other weakening snuck in.
  assert.ok(!config.includes("https://*.cloudflare.com"));
  assert.equal(config.match(/'unsafe-eval'/g)?.length, 2); // comment + dev only
  assert.ok(config.includes(`"object-src 'none'"`) && config.includes(`"default-src 'self'"`));
});
