import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { isAdminEmail } from "@backend/partner/admin.js";
import { markPayoutPaid } from "@backend/partner/settlement.js";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { payoutId?: string; providerRef?: string };
  if (!body.payoutId) return NextResponse.json({ error: "缺少 payoutId" }, { status: 400 });
  const p = await markPayoutPaid(body.payoutId, body.providerRef);
  return NextResponse.json({ ok: true, status: p.status });
}
