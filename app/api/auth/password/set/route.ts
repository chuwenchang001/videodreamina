import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@backend/auth/server.js";
import { setUserPassword } from "@backend/auth/users.js";
import { passwordError } from "@backend/auth/password.js";

export const runtime = "nodejs";

// 设置/重置登录密码。必须已登录(刚完成 OTP 验证、持有会话 cookie)。
export async function POST(req: Request) {
  try {
    const me = await requireUser();
    const body = await req.json().catch(() => ({}));
    const password = typeof body?.password === "string" ? body.password : "";
    const bad = passwordError(password);
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });

    await setUserPassword(me.sub, password);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof UnauthorizedError) return NextResponse.json({ error: "未登录" }, { status: 401 });
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
