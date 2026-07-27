import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { isAdminEmail, getPartnerList } from "@backend/partner/admin.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  return NextResponse.json({ partners: await getPartnerList() });
}
