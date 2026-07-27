import { NextResponse } from "next/server";
import { verifyOtp } from "@backend/auth/otp.js";
import { findOrCreateByEmail } from "@backend/auth/users.js";
import { signSession, SESSION_COOKIE, sessionCookieOptions } from "@backend/auth/session.js";
import { attributeReferral, REF_COOKIE } from "@backend/partner/referral.js";

export const runtime = "nodejs";

// 读 cookie 字符串里的某个值
function readCookie(req: Request, name: string): string | undefined {
  const m = req.headers.get("cookie")?.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : undefined;
}

// 校验验证码 → 登录(找/建用户)→ 写会话 cookie。新注册则按 vd_ref 归属到伙伴。
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email : "";
    const code = typeof body?.code === "string" ? body.code : "";
    if (!email || !code) return NextResponse.json({ error: "请填写邮箱与验证码" }, { status: 400 });

    const ok = await verifyOtp(email, code);
    if (!ok) return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });

    const { hasPassword, isNew, ...user } = await findOrCreateByEmail(email);
    // 未设密码(新注册或老用户尚未设)→ 前端引导设置登录密码
    const res = NextResponse.json({ ok: true, user, needsPassword: !hasPassword });
    res.cookies.set(SESSION_COOKIE, signSession(user), sessionCookieOptions());

    // 新注册 + 带分销 cookie → 归属到伙伴,并清掉 vd_ref
    if (isNew) {
      const ref = readCookie(req, REF_COOKIE);
      if (ref) {
        await attributeReferral(user.id, ref).catch(() => {});
        res.cookies.set(REF_COOKIE, "", { path: "/", maxAge: 0 });
      }
    }
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
