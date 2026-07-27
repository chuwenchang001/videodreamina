import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { isAdminEmail, getAdminDashboard } from "@backend/partner/admin.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 导出待打款批次 CSV(含解密后的收款信息,供线下/代付商打款)。
export async function GET() {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  const d = await getAdminDashboard();
  const head = ["periodDate", "partnerEmail", "country", "method", "holderName", "holderAddress", "bankName", "bankAddress", "swift", "routing", "account", "amount", "currency"];
  const lines = [head, ...d.pending.map((p) => [
    new Date(p.periodDate).toISOString(),
    p.partnerEmail, p.country, p.method, p.holderName, p.holderAddress, p.bankName, p.bankAddress, p.swift, p.routing, p.account,
    (p.amountMinor / 100).toFixed(2), p.currency,
  ])];
  const csv = lines.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=payouts.csv" },
  });
}
