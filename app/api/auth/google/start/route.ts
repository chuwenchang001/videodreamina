import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { googleAuthUrl, isGoogleConfigured } from "@backend/auth/google.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "vd_oauth_state";

function baseUrl(req: Request): string {
  return process.env.APP_URL || new URL(req.url).origin;
}

// 跳转到 Google 授权页(设置 state 防 CSRF)。
export async function GET(req: Request) {
  const base = baseUrl(req);
  if (!isGoogleConfigured()) {
    return NextResponse.redirect(`${base}/?authError=google_not_configured`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  const redirectUri = `${base}/api/auth/google/callback`;
  const res = NextResponse.redirect(googleAuthUrl(redirectUri, state));
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
