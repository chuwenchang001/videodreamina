// Stripe 充值入账核对:看 webhook 是否真的把钱变成了 credits。
// 查最近的正向流水,标出带 topUpRef(=Stripe session.id)的真实充值记录。
import "dotenv/config";
import { prisma } from "./db.js";

async function main() {
  const cfg = {
    secret: !!process.env.STRIPE_SECRET_KEY,
    webhook: !!process.env.STRIPE_WEBHOOK_SECRET,
  };
  console.log("Stripe 配置:", cfg.secret && cfg.webhook ? "✅ 已就绪" : "❌ 缺凭证", cfg);

  // 带 topUpRef 的 = 经 Stripe webhook 入账的充值
  const stripeTopUps = await prisma.creditTransaction.findMany({
    where: { topUpRef: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { user: { select: { email: true } } },
  });

  console.log(`\n=== Stripe 充值入账(topUpRef 非空)共 ${stripeTopUps.length} 条 ===`);
  if (stripeTopUps.length === 0) {
    console.log("(暂无。还没有任何一笔 Stripe 充值经 webhook 入账。)");
  }
  for (const t of stripeTopUps) {
    console.log(
      [
        t.createdAt.toISOString(),
        t.user?.email ?? t.userId,
        `+${t.credits.toString()} credits`,
        `余额→${t.balanceAfter.toString()}`,
        `ref=${t.topUpRef}`,
        t.description ?? "",
      ].join("  |  ")
    );
  }

  // 最近所有 CREDIT_TOPUP(含可能的手工/赠送对比)
  const recentTopups = await prisma.creditTransaction.findMany({
    where: { type: "CREDIT_TOPUP" },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { user: { select: { email: true } } },
  });
  console.log(`\n=== 最近 CREDIT_TOPUP 共 ${recentTopups.length} 条(含无 ref 的)===`);
  for (const t of recentTopups) {
    console.log(
      [t.createdAt.toISOString(), t.user?.email ?? t.userId, `+${t.credits.toString()}`, t.topUpRef ? `ref=${t.topUpRef}` : "无ref"].join("  |  ")
    );
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
