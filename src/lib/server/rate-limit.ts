import "server-only";
import { getSupabaseServer, isSupabaseServerConfigured } from "@/lib/services/supabase-server";

/**
 * Brute-force / abuse rate limiting.
 *
 * Primary store: Supabase RPCs (tearx_rate_limit_check/record/reset over
 * the ecobrew_rate_limits table — see supabase/migrations), which is shared
 * across serverless instances. If the RPCs are unavailable (e.g. the
 * migration has not been run yet) we log once and fall back to a
 * per-process in-memory limiter, which is best-effort only.
 */

interface Bucket {
  failures: number;
  lockedUntil: number;
}

const store = new Map<string, Bucket>();
const MAX_FAILURES = 5;
const BASE_LOCKOUT_MS = 10 * 60 * 1000; // 10 min
const MAX_LOCKOUT_MS = 60 * 60 * 1000; // 60 min

export interface RateLimitResult {
  locked: boolean;
  retryAfterSeconds: number;
}

function key(kind: string, id: string): string {
  return `${kind}:${id}`;
}

/**
 * Client IP. On Vercel the platform sets x-vercel-forwarded-for / x-real-ip
 * and overwrites x-forwarded-for, so those are trustworthy there; the
 * cf-connecting-ip fallback only applies behind Cloudflare.
 */
export function clientIp(req: Request): string {
  const vercel = req.headers.get("x-vercel-forwarded-for");
  if (vercel) return vercel.split(",")[0].trim() || "unknown";
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim() || "unknown";
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("cf-connecting-ip") || "unknown";
}

/* ------------------------- in-memory fallback ------------------------- */

function memoryCheck(k: string): RateLimitResult {
  const b = store.get(k);
  if (!b) return { locked: false, retryAfterSeconds: 0 };
  const now = Date.now();
  if (b.lockedUntil <= now) {
    store.delete(k);
    return { locked: false, retryAfterSeconds: 0 };
  }
  return { locked: true, retryAfterSeconds: Math.ceil((b.lockedUntil - now) / 1000) };
}

function memoryRecord(k: string, maxFailures: number, lockoutMs: number): RateLimitResult {
  const now = Date.now();
  const b = store.get(k) ?? { failures: 0, lockedUntil: 0 };
  if (b.lockedUntil <= now) {
    b.failures = b.failures >= maxFailures ? 1 : b.failures + 1;
    if (b.failures >= maxFailures) {
      const cooldown = Math.min(
        lockoutMs * Math.pow(2, b.failures - maxFailures),
        MAX_LOCKOUT_MS,
      );
      b.lockedUntil = now + cooldown;
    } else {
      b.lockedUntil = 0;
    }
  }
  store.set(k, b);
  const locked = b.lockedUntil > now;
  return {
    locked,
    retryAfterSeconds: locked ? Math.ceil((b.lockedUntil - now) / 1000) : 0,
  };
}

/* --------------------------- shared store ----------------------------- */

let warnedUnavailable = false;

async function rpc(
  fn: string,
  args: Record<string, unknown>,
): Promise<RateLimitResult | null> {
  if (!isSupabaseServerConfigured()) return null;
  try {
    const { data, error } = await getSupabaseServer().rpc(fn, args);
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== "object") return { locked: false, retryAfterSeconds: 0 };
    const r = row as { locked?: unknown; retry_after_seconds?: unknown };
    return {
      locked: r.locked === true,
      retryAfterSeconds:
        typeof r.retry_after_seconds === "number" ? r.retry_after_seconds : 0,
    };
  } catch (e) {
    if (!warnedUnavailable) {
      warnedUnavailable = true;
      console.warn(
        "Shared rate-limit store unavailable (run the latest Supabase migration); using in-memory fallback.",
        e instanceof Error ? e.message : e,
      );
    }
    return null;
  }
}

/** True if the key is currently locked out. */
export async function checkRateLimit(kind: string, id: string): Promise<RateLimitResult> {
  const k = key(kind, id);
  return (await rpc("tearx_rate_limit_check", { p_key: k })) ?? memoryCheck(k);
}

/**
 * Record one attempt/failure. Locks the key after `maxFailures` (default 5)
 * for `lockoutSeconds` (default 600), growing on repeat lockouts in the
 * shared store.
 */
export async function recordRateLimitHit(
  kind: string,
  id: string,
  options?: { maxFailures?: number; lockoutSeconds?: number },
): Promise<RateLimitResult> {
  const k = key(kind, id);
  const maxFailures = options?.maxFailures ?? MAX_FAILURES;
  const lockoutSeconds = options?.lockoutSeconds ?? BASE_LOCKOUT_MS / 1000;
  const shared = await rpc("tearx_rate_limit_record", {
    p_key: k,
    p_max_failures: maxFailures,
    p_lockout_seconds: lockoutSeconds,
  });
  // Keep the in-memory bucket warm too, so a later RPC outage does not
  // reset an attacker's progress to zero.
  const memory = memoryRecord(k, maxFailures, lockoutSeconds * 1000);
  return shared ?? memory;
}

/** Clear a key's state (e.g. after successful login). */
export async function resetRateLimit(kind: string, id: string): Promise<void> {
  const k = key(kind, id);
  store.delete(k);
  await rpc("tearx_rate_limit_reset", { p_key: k });
}
