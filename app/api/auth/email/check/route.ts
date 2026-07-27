import { NextResponse } from "next/server";
import { getAuthStatus } from "@backend/auth/users.js";
import { isValidEmail } from "@backend/auth/otp.js";

export const runtime = "nodejs";

// 查询邮箱注册状态:前端据此决定走「密码登录」还是「OTP 注册」。
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email : "";
    if (!isValidEmail(email)) return NextResponse.json({ error: "邮箱格式不正确" }, { status: 400 });
    const status = await getAuthStatus(email);
    return NextResponse.json({ ok: true, ...status });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
