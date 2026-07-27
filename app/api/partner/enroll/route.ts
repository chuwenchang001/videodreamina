import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { enrollPartner } from "@backend/partner/service.js";

export const runtime = "nodejs";

// 开通分销伙伴(自助):任何已登录用户均可开通,生成专属邀请码。
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  try {
    const r = await enrollPartner(user.sub);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
