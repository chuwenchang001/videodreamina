// ── 伙伴工作台后端服务:开通、概览、收款账户 ──────────────────────────────────
import crypto from "node:crypto";
import { prisma } from "../db.js";
import { encodeBankAccount, decodeBankAccount, maskBankAccount, type BankDetails } from "./bank.js";

// 邀请码字符集:去掉易混的 0/O/1/I,7 位。
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function genCode(): string {
  const b = crypto.randomBytes(7);
  let s = "";
  for (let i = 0; i < 7; i++) s += CODE_ALPHABET[b[i] % CODE_ALPHABET.length];
  return s;
}

const fmtUrl = (code: string) => `${process.env.APP_URL ?? ""}/r/${code}`;

/** 开通分销伙伴:置 isPartner + 生成唯一邀请码(已开通则直接返回原码)。 */
export async function enrollPartner(userId: string): Promise<{ referralCode: string; referralUrl: string }> {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { isPartner: true, referralCode: true } });
  if (me?.isPartner && me.referralCode) return { referralCode: me.referralCode, referralUrl: fmtUrl(me.referralCode) };

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = genCode();
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { isPartner: true, partnerSince: new Date(), referralCode: code },
      });
      return { referralCode: code, referralUrl: fmtUrl(code) };
    } catch {
      // referralCode @unique 撞了 → 换一个重试
    }
  }
  throw new Error("生成邀请码失败,请重试");
}

const maskEmail = (email?: string | null) => {
  if (!email) return "—";
  const [u, d] = email.split("@");
  return `${u.slice(0, 1)}***@${d ?? ""}`;
};

/** 伙伴工作台概览:邀请链接 + 统计 + 佣金明细 + 收款账户 + 打款记录。 */
export async function getPartnerOverview(userId: string) {
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { isPartner: true, referralCode: true, partnerSince: true },
  });
  if (!me?.isPartner || !me.referralCode) return { isPartner: false as const };

  const [referredCount, payingRows, byKind, payableAgg, paidAgg, events, acct, payouts] = await Promise.all([
    prisma.user.count({ where: { referrerPartnerId: userId } }),
    prisma.commissionEvent.findMany({ where: { partnerId: userId }, distinct: ["referredUserId"], select: { referredUserId: true } }),
    prisma.commissionEvent.groupBy({ by: ["kind"], where: { partnerId: userId }, _sum: { count: true } }),
    prisma.commissionEvent.aggregate({ where: { partnerId: userId, status: "PAYABLE" }, _sum: { commissionMinor: true } }),
    prisma.commissionEvent.aggregate({ where: { partnerId: userId, status: "PAID" }, _sum: { commissionMinor: true } }),
    prisma.commissionEvent.findMany({
      where: { partnerId: userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { referredUser: { select: { email: true } } },
    }),
    prisma.partnerPayoutAccount.findUnique({ where: { userId } }),
    prisma.payout.findMany({ where: { partnerId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  const videos = byKind.find((k) => k.kind === "VIDEO")?._sum.count ?? 0;
  const images = byKind.find((k) => k.kind === "IMAGE")?._sum.count ?? 0;

  return {
    isPartner: true as const,
    referralCode: me.referralCode,
    referralUrl: fmtUrl(me.referralCode),
    partnerSince: me.partnerSince,
    stats: {
      referredCount,
      payingCount: payingRows.length,
      videos,
      images,
      payableMinor: payableAgg._sum.commissionMinor ?? 0,
      paidMinor: paidAgg._sum.commissionMinor ?? 0,
    },
    events: events.map((e) => ({
      id: e.id,
      kind: e.kind,
      count: e.count,
      commissionMinor: e.commissionMinor,
      status: e.status,
      runId: e.runId,
      imageRunId: e.imageRunId,
      createdAt: e.createdAt,
      customer: maskEmail(e.referredUser?.email),
    })),
    payoutAccount: acct
      ? {
          country: acct.country,
          method: acct.method,
          holderName: acct.holderName,
          status: acct.status,
          // 账号脱敏(仅露后 4 位);其余非敏感字段回传以便编辑时预填。
          accountMasked: maskBankAccount(acct.accountRef),
          bank: nonSensitiveBank(acct.accountRef),
        }
      : null,
    payouts: payouts.map((p) => ({
      id: p.id,
      periodDate: p.periodDate,
      amountMinor: p.amountMinor,
      status: p.status,
      method: p.method,
      paidAt: p.paidAt,
    })),
  };
}

/** 回传非敏感的银行信息(账号不回传),供编辑时预填;解析失败返回 null。 */
function nonSensitiveBank(blob: string): Omit<BankDetails, "accountNumber"> | null {
  try {
    const d = decodeBankAccount(blob);
    return {
      swift: d.swift ?? "",
      bankName: d.bankName ?? "",
      bankAddress: d.bankAddress ?? "",
      holderAddress: d.holderAddress ?? "",
      routing: d.routing ?? "",
    };
  } catch {
    return null;
  }
}

/** 设置/更新收款账户(结构化银行信息整体加密后存)。 */
export async function setPayoutAccount(
  userId: string,
  input: { country: string; method: string; bank: BankDetails; holderName?: string | null }
) {
  const accountRef = encodeBankAccount(input.bank);
  await prisma.partnerPayoutAccount.upsert({
    where: { userId },
    update: { country: input.country, method: input.method, accountRef, holderName: input.holderName ?? null, status: "confirmed" },
    create: { userId, country: input.country, method: input.method, accountRef, holderName: input.holderName ?? null, status: "confirmed" },
  });
  return { ok: true };
}
