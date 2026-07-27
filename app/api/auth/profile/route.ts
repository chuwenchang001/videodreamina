import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { updateUserName } from "@backend/auth/users.js";
import { signSession, SESSION_COOKIE, sessionCookieOptions } from "@backend/auth/session.js";

export const runtime = "nodejs";

// 更新账号昵称。改完重新签发 session cookie,使顶部头像/昵称即时同步(无需重新登录)。
export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (!u) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { name?: string };
  const name = typeof body.name === "string" ? body.name : "";
  if (name.length > 40) return NextResponse.json({ error: "昵称过长(≤40)" }, { status: 400 });

  const user = await updateUserName(u.sub, name);
  const res = NextResponse.json({
    ok: true,
    user: { id: user.id, email: user.email, name: user.name, image: user.image },
  });
  res.cookies.set(SESSION_COOKIE, signSession(user), sessionCookieOptions());
  return res;
}
