/**
 * Cloudflare Turnstile server verification for protected forms (contact, auth, checkout, reviews).
 *
 * Pure on purpose (no env reads, no `server-only` import): the route reads
 * TURNSTILE_SECRET_KEY and passes it in, so this logic is unit-testable
 * with a stubbed fetch. Never import this from a client component.
 *
 * Fail modes are explicit:
 * - no secret configured  -> ok, bypassed (deploying before the env vars
 *   are set must not break the form)
 * - token missing/too long or Cloudflare says success !== true -> invalid
 * - network error, timeout, non-200 or unreadable body -> unavailable
 *   (fail closed: an outage never counts as a pass)
 *
 * No hostname is hardcoded or checked: the same repo also deploys to a
 * second Vercel project, and which hostnames the widget allows is a
 * Cloudflare widget setting, not a code decision.
 */

export type TurnstileVerification =
  | { ok: true; bypassed: boolean }
  | { ok: false; reason: "missing" | "invalid" | "unavailable" };

export const TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Cloudflare tokens are at most 2048 characters.
const MAX_TOKEN_LENGTH = 2048;
const DEFAULT_TIMEOUT_MS = 5000;

type FetchLike = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export async function verifyTurnstileToken(options: {
  secret: string | undefined;
  token: unknown;
  remoteIp?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}): Promise<TurnstileVerification> {
  const secret = options.secret?.trim();
  if (!secret) return { ok: true, bypassed: true };

  if (typeof options.token !== "string" || !options.token.trim()) {
    return { ok: false, reason: "missing" };
  }
  const token = options.token.trim();
  if (token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "invalid" };

  const fetchImpl = options.fetchImpl ?? (fetch as unknown as FetchLike);
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  try {
    const body: Record<string, string> = { secret, response: token };
    // Optional, and only when the platform gave us a real address.
    if (options.remoteIp && options.remoteIp !== "unknown") {
      body.remoteip = options.remoteIp;
    }
    const res = await fetchImpl(TURNSTILE_SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, reason: "unavailable" };
    const data = (await res.json().catch(() => null)) as {
      success?: unknown;
    } | null;
    if (!data || typeof data !== "object") {
      return { ok: false, reason: "unavailable" };
    }
    // Explicit true only — truthy strings/numbers do not pass.
    return data.success === true
      ? { ok: true, bypassed: false }
      : { ok: false, reason: "invalid" };
  } catch {
    // Network failure or the bounded timeout above. The secret and token
    // are deliberately not logged.
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
