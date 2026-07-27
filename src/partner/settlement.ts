// ── 每日结算 + 标记打款 ───────────────────────────────────────────────────────
// 把每个伙伴「未归批的 PAYABLE 佣金」(≥ 起结额、且已填收款账户)聚合成一笔 Payout
// (PENDING),并给这些 CommissionEvent 打上 payoutId(仍 PAYABLE,直到实际打款)。
// 后台标记打款后,Payout→PAID,关联佣金 →PAID。
import { prisma } from "../db.js";

export async function runDailySettlement(): Promise<{ created: number; totalMinor: number }> {
  const cfg = await prisma.commissionConfig.findUnique({ where: { id: "default" } });
  const minPayout = cfg?.minPayoutMinor ?? 2000;
  const currency = cfg?.currency ?? "usd";

  // 有「未归批可结算佣金」的伙伴
  const groups = await prisma.commissionEvent.groupBy({
    by: ["partnerId"],
    where: { status: "PAYABLE", payoutId: null },
    _sum: { commissionMinor: true },
  });

  let created = 0;
  let totalMinor = 0;
  const now = new Date();

  for (const g of groups) {
    if ((g._sum.commissionMinor ?? 0) < minPayout) continue;
    const acct = await prisma.partnerPayoutAccount.findUnique({ where: { userId: g.partnerId } });
    if (!acct) continue; // 没填收款账户 → 留到以后(继续累计)

    // 事务内重算金额(防与新增佣金竞态),达标才建批次并归批
    const res = await prisma.$transaction(async (tx) => {
      const agg = await tx.commissionEvent.aggregate({
        where: { partnerId: g.partnerId, status: "PAYABLE", payoutId: null },
        _sum: { commissionMinor: true },
      });
      const amount = agg._sum.commissionMinor ?? 0;
      if (amount < minPayout) return null;
      const payout = await tx.payout.create({
        data: { partnerId: g.partnerId, periodDate: now, amountMinor: amount, currency, method: acct.method, status: "PENDING" },
      });
      await tx.commissionEvent.updateMany({
        where: { partnerId: g.partnerId, status: "PAYABLE", payoutId: null },
        data: { payoutId: payout.id },
      });
      return amount;
    });

    if (res != null) {
      created++;
      totalMinor += res;
    }
  }

  console.log(`[settlement] 生成 ${created} 笔打款批次,合计 ${(totalMinor / 100).toFixed(2)}`);
  return { created, totalMinor };
}

/** 后台标记某批次已打款:Payout→PAID,关联佣金→PAID。 */
export async function markPayoutPaid(payoutId: string, providerRef?: string | null) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.payout.update({
      where: { id: payoutId },
      data: { status: "PAID", paidAt: new Date(), providerRef: providerRef ?? null },
    });
    await tx.commissionEvent.updateMany({ where: { payoutId }, data: { status: "PAID" } });
    return p;
  });
}
