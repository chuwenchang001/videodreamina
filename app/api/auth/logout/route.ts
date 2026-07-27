import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@backend/auth/session.js";

export const runtime = "nodejs";

// 退出登录:清除会话 cookie。
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
