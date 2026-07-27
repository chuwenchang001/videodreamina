// ── 账号计费(Credits)核心 ───────────────────────────────────────────────────
// 衡量:每张图片 / 每秒视频 各消耗多少 Credits(销售价,存 CreditPrice 表)。
// 统计:每个任务完成后按用量算出消耗,写一条 CreditTransaction(挂到 run/imageRun)。
// 扣减:在同一事务里扣 User.creditsBalance、加 creditsUsed,并记 balanceAfter。
// 闸门:创建新任务前,余额 < 0 即拒绝(余额可被一次任务扣成负,之后须充值)。
//
// 真相来源是 CreditTransaction 台账;User 上的 creditsBalance/creditsUsed 是冗余汇总,
// 始终与台账在同一事务内一起更新,保证一致。每个 run/imageRun 仅扣一次(@unique 幂等)。

import { Prisma, CreditUnit, CreditTxnType } from "@prisma/client";
import { prisma } from "../db.js";
import { CREDITS_SIGNUP_GRANT, DEFAULT_CREDIT_PRICES } from "./config.js";

const D = (n: Prisma.Decimal.Value) => new Prisma.Decimal(n);

// ── 销售单价 ──────────────────────────────────────────────────────────────────

/** 读取当前销售单价(Credits)。表缺行时回退到 DEFAULT_CREDIT_PRICES。 */
export async function getCreditPrices(): Promise<Record<CreditUnit, Prisma.Decimal>> {
  const rows = await prisma.creditPrice.findMany();
  const map = new Map(rows.map((r) => [r.unit, r.credits]));
  return {
    IMAGE: map.get("IMAGE") ?? D(DEFAULT_CREDIT_PRICES.IMAGE),
    VIDEO_SECOND: map.get("VIDEO_SECOND") ?? D(DEFAULT_CREDIT_PRICES.VIDEO_SECOND),
  };
}

/** 改销售单价(owner 用)。upsert 单例行。 */
export async function setCreditPrice(unit: CreditUnit, credits: number) {
  return prisma.creditPrice.upsert({
    where: { unit },
    update: { credits: D(credits) },
    create: { unit, credits: D(credits) },
  });
}

// ── 账号余额 / 闸门 ───────────────────────────────────────────────────────────

/** 首次接触账号时发放注册赠送(幂等:已有任何流水则不再发)。 */
export async function ensureCreditAccount(userId: string): Promise<void> {
  if (!(CREDITS_SIGNUP_GRANT > 0)) return;
  const existing = await prisma.creditTransaction.count({ where: { userId } });
  if (existing > 0) return;
  await topUp(userId, CREDITS_SIGNUP_GRANT, {
    type: "SIGNUP_GRANT",
    description: "注册赠送",
  }).catch(() => {}); // 并发首次请求可能重复,忽略即可(已 count 守卫)
}

/** 创建新任务前的闸门:余额 < 0 即拒绝。返回是否放行 + 当前余额。 */
export async function canCreateTask(
  userId: string
): Promise<{ allowed: boolean; balance: Prisma.Decimal }> {
  await ensureCreditAccount(userId);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { creditsBalance: true },
  });
  const balance = user?.creditsBalance ?? D(0);
  return { allowed: balance.gte(0), balance };
}

/** 账号计费概览(余额、累计用量、当前单价、最近流水)。 */
export async function getCreditStatus(userId: string) {
  await ensureCreditAccount(userId);
  const [user, prices, transactions, topAgg, spendAgg] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        name: true,
        image: true,
        createdAt: true,
        emailVerified: true,
        creditsBalance: true,
        creditsUsed: true,
      },
    }),
    getCreditPrices(),
    prisma.creditTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    // 充值/赠送合计(正向)与消耗合计(负向),全量聚合,不受 take:100 影响
    prisma.creditTransaction.aggregate({
      where: { userId, credits: { gt: 0 } },
      _sum: { credits: true },
    }),
    prisma.creditTransaction.aggregate({
      where: { userId, credits: { lt: 0 } },
      _sum: { credits: true },
    }),
  ]);
  return {
    user,
    balance: user?.creditsBalance ?? D(0),
    used: user?.creditsUsed ?? D(0),
    toppedUp: topAgg._sum.credits ?? D(0),
    spent: (spendAgg._sum.credits ?? D(0)).abs(),
    prices,
    transactions,
  };
}

// ── 充值 / 调整(正向记账)──────────────────────────────────────────────────────

/** 增加余额并记一条流水(充值 / 赠送 / 正向调整)。支付成功后调用。
 *  传 ref(如 Stripe session id)即开启幂等:同一 ref 已入账则直接返回原记录,
 *  不重复加 credits(靠 topUpRef 的 @unique 兜底并发/重发)。 */
export async function topUp(
  userId: string,
  credits: number,
  opts?: {
    type?: CreditTxnType;
    description?: string;
    metadata?: Prisma.InputJsonValue;
    ref?: string;
  }
) {
  const amount = D(credits);
  return prisma.$transaction(async (tx) => {
    // 幂等:该笔充值已入账则直接返回原记录(webhook 重发安全)
    if (opts?.ref) {
      const ex = await tx.creditTransaction.findUnique({ where: { topUpRef: opts.ref } });
      if (ex) return ex;
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const balanceAfter = user.creditsBalance.plus(amount);
    await tx.user.update({
      where: { id: userId },
      data: { creditsBalance: balanceAfter },
    });
    return tx.creditTransaction.create({
      data: {
        userId,
        type: opts?.type ?? "CREDIT_TOPUP",
        credits: amount,
        balanceAfter,
        topUpRef: opts?.ref,
        description: opts?.description,
        metadata: opts?.metadata,
      },
    });
  });
}

// ── 用量扣减(负向记账)──────────────────────────────────────────────────────────

/** 在一个事务里扣费 + 写流水。靠 runId/imageRunId 的 @unique 保证幂等(同一任务只扣一次)。 */
async function applyUsageDebit(params: {
  userId: string;
  unit: CreditUnit;
  quantity: number;
  unitPrice: Prisma.Decimal;
  runId?: string;
  imageRunId?: string;
  description: string;
  metadata?: Prisma.InputJsonValue;
}) {
  const cost = params.unitPrice.times(params.quantity);
  if (cost.lte(0)) return null;

  return prisma.$transaction(async (tx) => {
    // 幂等:该任务已扣过则直接返回原记录
    if (params.runId) {
      const ex = await tx.creditTransaction.findUnique({ where: { runId: params.runId } });
      if (ex) return ex;
    }
    if (params.imageRunId) {
      const ex = await tx.creditTransaction.findUnique({ where: { imageRunId: params.imageRunId } });
      if (ex) return ex;
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: params.userId } });
    const balanceAfter = user.creditsBalance.minus(cost);
    await tx.user.update({
      where: { id: params.userId },
      data: { creditsBalance: balanceAfter, creditsUsed: user.creditsUsed.plus(cost) },
    });
    return tx.creditTransaction.create({
      data: {
        userId: params.userId,
        type: "DEBIT_USAGE",
        credits: cost.negated(),
        balanceAfter,
        runId: params.runId,
        imageRunId: params.imageRunId,
        quantity: D(params.quantity),
        unit: params.unit,
        description: params.description,
        metadata: params.metadata,
      },
    });
  });
}

/** 视频 run 完成后扣费:按本次实际生成的总秒数 × 每秒单价。 */
export async function chargeVideoRun(runId: string) {
  const run = await prisma.run.findUnique({
    where: { id: runId },
    select: { userId: true },
  });
  if (!run?.userId) return null; // 匿名 / 无归属:不计费
  const seconds = await videoBilledSeconds(runId);
  if (seconds <= 0) return null; // 没产出视频(如仅 understand 阶段):不计费
  const prices = await getCreditPrices();
  return applyUsageDebit({
    userId: run.userId,
    unit: "VIDEO_SECOND",
    quantity: seconds,
    unitPrice: prices.VIDEO_SECOND,
    runId,
    description: `视频生成 ${seconds}s`,
    metadata: { seconds, perSecondCredits: prices.VIDEO_SECOND.toNumber() },
  });
}

/** 图片 run 完成后扣费:按成功成图张数 × 每张单价。 */
export async function chargeImageRun(imageRunId: string) {
  const run = await prisma.imageRun.findUnique({
    where: { id: imageRunId },
    select: { userId: true },
  });
  if (!run?.userId) return null;
  const okCount = await prisma.generatedImage.count({
    where: { runId: imageRunId, status: "ok" },
  });
  if (okCount <= 0) return null;
  const prices = await getCreditPrices();
  return applyUsageDebit({
    userId: run.userId,
    unit: "IMAGE",
    quantity: okCount,
    unitPrice: prices.IMAGE,
    imageRunId,
    description: `图片生成 ${okCount} 张`,
    metadata: { images: okCount, perImageCredits: prices.IMAGE.toNumber() },
  });
}

/** 取本次视频 run 实际生成的总计费秒数(各段时长之和)。 */
async function videoBilledSeconds(runId: string): Promise<number> {
  const step = await prisma.step.findFirst({
    where: { runId, skillName: "VIDEO_GENERATION", status: "SUCCEEDED" },
    orderBy: { createdAt: "desc" },
    select: { output: true },
  });
  const out = (step?.output ?? {}) as any;
  if (typeof out.billedSeconds === "number") return out.billedSeconds;
  if (Array.isArray(out.segments)) {
    const s = out.segments.reduce((a: number, x: any) => a + (Number(x?.durationSec) || 0), 0);
    if (s > 0) return s;
  }
  if (typeof out.totalDurationSec === "number") return out.totalDurationSec;
  return 0;
}
