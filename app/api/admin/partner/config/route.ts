import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { isAdminEmail, updateCommissionConfig } from "@backend/partner/admin.js";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (!u || !isAdminEmail(u.email)) return NextResponse.json({ error: "无权限" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const toMinor = (v: unknown) => Math.max(0, Math.round(Number(v)));
  const perVideoMinor = toMinor(b.perVideoMinor);
  const perImageMinor = toMinor(b.perImageMinor);
  const minPayoutMinor = toMinor(b.minPayoutMinor);
  if (![perVideoMinor, perImageMinor, minPayoutMinor].every(Number.isFinite))
    return NextResponse.json({ error: "参数无效" }, { status: 400 });
  await updateCommissionConfig({ perVideoMinor, perImageMinor, minPayoutMinor });
  return NextResponse.json({ ok: true });
}
