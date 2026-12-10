import { cookies } from "next/headers";
import { encodeToken, decodeToken } from "./token";

export { encodeToken, decodeToken };

export type SessionUser = {
  /** Supabase Auth stable subject id (sub claim). */
  sub: string;
  email: string;
  name: string;
  picture?: string;
  /**
   * TeaRX account id keying orders in ecobrew_users. For Google users this is
   * resolved from the ecobrew_users row linked by supabase_auth_id (never
   * derived from the email), so different people cannot collide.
   */
  userId: string;
};

export const SESSION_COOKIE = "tearx_session";
const USER_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

/** Encode a SessionUser token (used for the tearx_session cookie). */
export function encodeSession(user: SessionUser): string {
  return encodeToken({ ...user }, USER_MAX_AGE);
}

/** Verify signature, expiry, and the required user fields. */
export function decodeSession(token: string): SessionUser | null {
  const payload = decodeToken(token);
  if (!payload || typeof payload.sub !== "string" || typeof payload.email !== "string") {
    return null;
  }
  return {
    sub: payload.sub,
    email: payload.email,
    name: typeof payload.name === "string" ? payload.name : "",
    picture: typeof payload.picture === "string" ? payload.picture : undefined,
    userId: typeof payload.userId === "string" ? payload.userId : "",
  };
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, encodeSession(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: USER_MAX_AGE,
  });
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? decodeSession(token) : null;
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
