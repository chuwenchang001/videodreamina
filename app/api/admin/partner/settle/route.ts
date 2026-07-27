import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { isAdminEmail } from "@backend/partner/admin.js";
import { runDailySettlement } from "@backend/partner/settlement.js";

export const runtime = "nodejs";

// 手动触发一次结算(后台「立即结算」按钮)。
export async function POST() {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  const r = await runDailySettlement();
  return NextResponse.json({ ok: true, ...r });
}
