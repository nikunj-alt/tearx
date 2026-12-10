import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  await clearSessionCookie();
  const res = NextResponse.redirect(new URL("/", req.nextUrl.origin));
  return res;
}
