// ── 分销后台(owner)──────────────────────────────────────────────────────────
// 鉴权:env ADMIN_EMAILS(逗号分隔白名单)。看配置/待打款批次/伙伴概况,改单价,标打款。
import { prisma } from "../db.js";
import { decodeBankAccount } from "./bank.js";

export function isAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/** 后台总览:佣金配置 + 待打款批次(含解密后的收款信息,供打款)+ 概况统计。 */
export async function getAdminDashboard() {
  const [config, pending, partnerCount, payableAgg, paidAgg] = await Promise.all([
    prisma.commissionConfig.findUnique({ where: { id: "default" } }),
    prisma.payout.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: { partner: { select: { email: true } } },
    }),
    prisma.user.count({ where: { isPartner: true } }),
    prisma.commissionEvent.aggregate({ where: { status: "PAYABLE", payoutId: null }, _sum: { commissionMinor: true } }),
    prisma.commissionEvent.aggregate({ where: { status: "PAID" }, _sum: { commissionMinor: true } }),
  ]);

  // 待打款批次带上收款账户(解密)
  const pendingRows = await Promise.all(
    pending.map(async (p) => {
      const acct = await prisma.partnerPayoutAccount.findUnique({ where: { userId: p.partnerId } });
      // 解出全部银行信息(账号 + SWIFT + 开户行 + 地址等),供打款。
      let bank = { accountNumber: "", swift: "", bankName: "", bankAddress: "", holderAddress: "", routing: "" };
      try {
        if (acct) {
          const d = decodeBankAccount(acct.accountRef);
          bank = {
            accountNumber: d.accountNumber ?? "",
            swift: d.swift ?? "",
            bankName: d.bankName ?? "",
            bankAddress: d.bankAddress ?? "",
            holderAddress: d.holderAddress ?? "",
            routing: d.routing ?? "",
          };
        }
      } catch {
        bank = { ...bank, accountNumber: "(解密失败)" };
      }
      return {
        id: p.id,
        partnerEmail: p.partner.email,
        amountMinor: p.amountMinor,
        currency: p.currency,
        periodDate: p.periodDate,
        country: acct?.country ?? "",
        method: acct?.method ?? p.method ?? "",
        holderName: acct?.holderName ?? "",
        account: bank.accountNumber, // 兼容旧字段名
        swift: bank.swift,
        bankName: bank.bankName,
        bankAddress: bank.bankAddress,
        holderAddress: bank.holderAddress,
        routing: bank.routing,
      };
    })
  );

  return {
    config: config ?? { perVideoMinor: 20, perImageMinor: 1, minPayoutMinor: 2000, currency: "usd" },
    pending: pendingRows,
    summary: {
      partnerCount,
      unsettledMinor: payableAgg._sum.commissionMinor ?? 0, // 尚未归批的待结算
      paidMinor: paidAgg._sum.commissionMinor ?? 0,
    },
  };
}

/** 伙伴列表(后台「伙伴数」点开):邮箱、注册时间、开通时间、邀请码、推荐数、累计佣金。 */
export async function getPartnerList() {
  const partners = await prisma.user.findMany({
    where: { isPartner: true },
    select: { id: true, email: true, createdAt: true, partnerSince: true, referralCode: true },
    orderBy: [{ partnerSince: "desc" }, { createdAt: "desc" }],
  });
  if (partners.length === 0) return [];

  const ids = partners.map((p) => p.id);
  const [refCounts, commAgg] = await Promise.all([
    prisma.user.groupBy({ by: ["referrerPartnerId"], where: { referrerPartnerId: { in: ids } }, _count: { _all: true } }),
    prisma.commissionEvent.groupBy({ by: ["partnerId"], where: { partnerId: { in: ids } }, _sum: { commissionMinor: true } }),
  ]);
  const refMap = new Map(refCounts.map((r) => [r.referrerPartnerId, r._count._all]));
  const commMap = new Map(commAgg.map((c) => [c.partnerId, c._sum.commissionMinor ?? 0]));

  return partners.map((p) => ({
    email: p.email,
    createdAt: p.createdAt,
    partnerSince: p.partnerSince,
    referralCode: p.referralCode,
    referredCount: refMap.get(p.id) ?? 0,
    commissionMinor: commMap.get(p.id) ?? 0,
  }));
}

export async function updateCommissionConfig(input: { perVideoMinor: number; perImageMinor: number; minPayoutMinor: number }) {
  return prisma.commissionConfig.upsert({
    where: { id: "default" },
    update: input,
    create: { id: "default", ...input },
  });
}
