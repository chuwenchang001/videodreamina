import { NextResponse } from "next/server";
import { exchangeGoogleCode, fetchGoogleProfile } from "@backend/auth/google.js";
import { findOrCreateByGoogle } from "@backend/auth/users.js";
import { signSession, SESSION_COOKIE, sessionCookieOptions } from "@backend/auth/session.js";
import { attributeReferral, REF_COOKIE } from "@backend/partner/referral.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "vd_oauth_state";

function baseUrl(req: Request): string {
  return process.env.APP_URL || new URL(req.url).origin;
}

// Google 回调:校验 state → 换 token → 取资料 → 找/建用户 → 写会话 → 回首页。
export async function GET(req: Request) {
  const base = baseUrl(req);
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = req.headers.get("cookie")?.match(/vd_oauth_state=([^;]+)/)?.[1];

  const fail = (reason: string) => {
    const res = NextResponse.redirect(`${base}/?authError=${reason}`);
    res.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  };

  if (url.searchParams.get("error")) return fail("google_denied");
  if (!code || !state || !cookieState || state !== cookieState) return fail("google_state");

  try {
    const redirectUri = `${base}/api/auth/google/callback`;
    const { access_token } = await exchangeGoogleCode(code, redirectUri);
    const profile = await fetchGoogleProfile(access_token);
    const { isNew, ...user } = await findOrCreateByGoogle(profile);

    const res = NextResponse.redirect(`${base}/?auth=ok`);
    res.cookies.set(SESSION_COOKIE, signSession(user), sessionCookieOptions());
    res.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });

    // 新注册 + 带分销 cookie → 归属到伙伴,并清掉 vd_ref
    if (isNew) {
      const ref = req.headers.get("cookie")?.match(new RegExp("(?:^|;\\s*)" + REF_COOKIE + "=([^;]+)"))?.[1];
      if (ref) {
        await attributeReferral(user.id, decodeURIComponent(ref)).catch(() => {});
        res.cookies.set(REF_COOKIE, "", { path: "/", maxAge: 0 });
      }
    }
    return res;
  } catch (e) {
    console.error("[auth][google] callback error:", e);
    return fail("google_failed");
  }
}
