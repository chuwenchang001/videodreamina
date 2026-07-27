import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { getPartnerOverview } from "@backend/partner/service.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 伙伴工作台概览(未开通则返回 isPartner:false,前端展示开通入口)。
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const data = await getPartnerOverview(user.sub);
  return NextResponse.json(data);
}
