import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Compact HMAC-signed tokens: <b64(payload)>.<b64(sig)>.
 * Pure (no next/headers) so the logic is unit-testable. Every token carries
 * a required numeric `exp` (unix seconds); tokens without one, with extra
 * segments, or past expiry are rejected.
 */

export function tokenSecret(): string {
  const s = process.env.TEARX_SESSION_SECRET ?? process.env.ECOBREW_SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new Error(
      "TEARX_SESSION_SECRET (or legacy ECOBREW_SESSION_SECRET) must be set (>=16 chars) to sign session cookies.",
    );
  }
  return s;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodeTokenWithSecret(
  payload: Record<string, unknown>,
  maxAgeSeconds: number,
  secret: string,
): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + maxAgeSeconds }),
  ).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function decodeTokenWithSecret(
  token: string,
  secret: string,
): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(body, secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    const exp = payload.exp;
    if (typeof exp !== "number" || !Number.isFinite(exp)) return null;
    if (exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function encodeToken(
  payload: Record<string, unknown>,
  maxAgeSeconds: number,
): string {
  return encodeTokenWithSecret(payload, maxAgeSeconds, tokenSecret());
}

export function decodeToken(token: string): Record<string, unknown> | null {
  return decodeTokenWithSecret(token, tokenSecret());
}
