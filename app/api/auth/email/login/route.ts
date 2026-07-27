import { NextResponse } from "next/server";
import { loginWithPassword } from "@backend/auth/users.js";
import { signSession, SESSION_COOKIE, sessionCookieOptions } from "@backend/auth/session.js";

export const runtime = "nodejs";

// 邮箱+密码登录(已注册且已设密码的用户)。
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || !password) return NextResponse.json({ error: "请填写邮箱与密码" }, { status: 400 });

    const user = await loginWithPassword(email, password);
    if (!user) return NextResponse.json({ error: "邮箱或密码错误" }, { status: 401 });

    const res = NextResponse.json({ ok: true, user });
    res.cookies.set(SESSION_COOKIE, signSession(user), sessionCookieOptions());
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
