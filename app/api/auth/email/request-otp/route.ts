import { NextResponse } from "next/server";
import { requestOtp } from "@backend/auth/otp.js";

export const runtime = "nodejs";

// 申请邮箱验证码。
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email : "";
    if (!email) return NextResponse.json({ error: "请填写邮箱" }, { status: 400 });
    const { delivered } = await requestOtp(email);
    // delivered=false 表示 SMTP 未配置(开发回退,验证码已打到服务端日志)
    return NextResponse.json({ ok: true, delivered });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
