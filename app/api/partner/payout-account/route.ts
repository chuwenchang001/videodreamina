import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { setPayoutAccount } from "@backend/partner/service.js";
import { prisma } from "@backend/db.js";

export const runtime = "nodejs";

const COUNTRIES = ["th", "sg", "vn", "id", "cn", "ph", "jp", "kr"];
// 本期仅支持银行打款(每月一次,线下电汇)。
const METHODS = ["bank"];

// 伙伴设置/更新收款账户(仅伙伴可设;银行信息整体加密后存)。
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { id: user.sub }, select: { isPartner: true } });
  if (!me?.isPartner) return NextResponse.json({ error: "请先开通分销伙伴" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as {
    country?: string;
    method?: string;
    accountNumber?: string;
    swift?: string;
    bankName?: string;
    bankAddress?: string;
    holderAddress?: string;
    routing?: string;
    holderName?: string;
  };
  const country = String(body.country ?? "");
  const method = String(body.method ?? "bank");
  const accountNumber = String(body.accountNumber ?? "").trim();
  const swift = String(body.swift ?? "").trim();
  const bankName = String(body.bankName ?? "").trim();
  if (!COUNTRIES.includes(country)) return NextResponse.json({ error: "国家无效" }, { status: 400 });
  if (!METHODS.includes(method)) return NextResponse.json({ error: "收款方式无效" }, { status: 400 });
  if (accountNumber.length < 4) return NextResponse.json({ error: "请填写银行账号" }, { status: 400 });
  if (swift.length < 6) return NextResponse.json({ error: "请填写 SWIFT/BIC 代码" }, { status: 400 });
  if (bankName.length < 2) return NextResponse.json({ error: "请填写开户银行名称" }, { status: 400 });

  await setPayoutAccount(user.sub, {
    country,
    method,
    holderName: body.holderName,
    bank: {
      accountNumber,
      swift,
      bankName,
      bankAddress: body.bankAddress,
      holderAddress: body.holderAddress,
      routing: body.routing,
    },
  });
  return NextResponse.json({ ok: true });
}
