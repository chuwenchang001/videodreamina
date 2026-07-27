import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { isAdminEmail } from "@backend/partner/admin.js";
import { listByomUsers, setByomEnabled } from "@backend/billing/byom.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 后台:管理「自带模型(BYOM)」白名单。鉴权同分销后台(ADMIN_EMAILS 白名单)。
// GET  → 已打标签的账号列表
// POST { email, enabled } → 给某账号打/取消 BYOM 标签
export async function GET() {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  const users = await listByomUsers();
  return NextResponse.json({ users });
}

export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { email?: string; enabled?: boolean };
  if (!body.email || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "缺少 email 或 enabled" }, { status: 400 });
  }
  try {
    await setByomEnabled(body.email, body.enabled);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "USER_NOT_FOUND") return NextResponse.json({ error: "账号不存在(邮箱未注册)" }, { status: 404 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
