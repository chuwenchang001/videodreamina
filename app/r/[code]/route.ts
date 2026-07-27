import { NextResponse } from "next/server";
import { resolvePartnerByCode, REF_COOKIE, REF_COOKIE_MAX_AGE } from "@backend/partner/referral.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 伙伴专属邀请链接 /r/<code>:有效则种 cookie vd_ref(90 天)→ 302 跳主页;
// 之后访客在主页正常注册时,这条 cookie 会把新账号归属到该伙伴。
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const base = process.env.APP_URL || new URL(req.url).origin;

  const res = NextResponse.redirect(base + "/");
  const partnerId = await resolvePartnerByCode(code);
  if (partnerId) {
    res.cookies.set(REF_COOKIE, code, {
      path: "/",
      maxAge: REF_COOKIE_MAX_AGE,
      sameSite: "lax",
    });
  }
  return res;
}
