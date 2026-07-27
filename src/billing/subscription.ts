// ── 订阅 / 配额核心 ───────────────────────────────────────────────────────────
// 计费模型:用户订阅一个套餐(plans.ts),每个计费周期内有「广告视频数」「广告图片数」
// 两份配额。闸门:创建任务前要求有「可用订阅」且对应配额未用尽。计量:任务完成后按用量
// 增加 videosUsed/imagesUsed,并写一条 UsageEvent(挂到 run/imageRun,@unique 幂等)。
// 续期:Stripe 订阅每进入新周期(customer.subscription.updated,周期推进),清零当期用量。
//
// 真相来源是 Subscription 行(每用户一条)+ UsageEvent 台账。旧的 Credits 表不再使用。

import { Prisma, SubStatus, UsageKind, CommissionKind } from "@prisma/client";
import { prisma } from "../db.js";
import { getPlan, type Plan, type PlanId } from "./plans.js";

// 计佣:被推荐的付费客户每次「付费消耗」给伙伴记一条 CommissionEvent(与用量同事务,
// 靠 runId/imageRunId @unique 幂等)。视频按个数 × perVideoMinor、图片按张数 × perImageMinor。
async function accrueCommissionTx(
  tx: Prisma.TransactionClient,
  params: { userId: string; referrerPartnerId: string; kind: UsageKind; quantity: number; runId?: string; imageRunId?: string }
) {
  if (!params.referrerPartnerId || params.referrerPartnerId === params.userId) return; // 自荐/无归属跳过
  const cfg = await tx.commissionConfig.findUnique({ where: { id: "default" } });
  const perUnit = params.kind === "VIDEO" ? cfg?.perVideoMinor ?? 20 : cfg?.perImageMinor ?? 1;
  const commissionMinor = perUnit * params.quantity;
  if (commissionMinor <= 0) return;
  await tx.commissionEvent.create({
    data: {
      partnerId: params.referrerPartnerId,
      referredUserId: params.userId,
      kind: params.kind === "VIDEO" ? CommissionKind.VIDEO : CommissionKind.IMAGE,
      count: params.quantity,
      commissionMinor,
      currency: cfg?.currency ?? "usd",
      runId: params.runId,
      imageRunId: params.imageRunId,
      status: "PAYABLE",
    },
  });
}

const VIDEO_SECONDS_PER_UNIT = 15; // 一个「广告视频」配额单位 = 15s,按此向上取整折算

/** 每账号一次性免费试用配额(无订阅时可用):1 个 15s 视频 + 6 张图片。 */
export const FREE_TRIAL = { videos: 1, images: 6 } as const;

// ── 状态映射 ──────────────────────────────────────────────────────────────────

/** Stripe 订阅状态 → 本系统 SubStatus。 */
export function mapStripeStatus(s: string): SubStatus {
  switch (s) {
    case "active":
    case "trialing":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
      return "PAST_DUE";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    default:
      return "INCOMPLETE"; // incomplete / 其它
  }
}

// ── 读取 / 闸门 ───────────────────────────────────────────────────────────────

/** 取用户订阅行(可能不存在 / 已过期 / 非生效)。 */
export async function getSubscription(userId: string) {
  return prisma.subscription.findUnique({ where: { userId } });
}

/** 订阅是否「当前可用」:状态 ACTIVE 且未过当期。 */
export function isUsable(sub: { status: SubStatus; periodEnd: Date } | null): boolean {
  return !!sub && sub.status === "ACTIVE" && sub.periodEnd.getTime() > Date.now();
}

export type GateReason = "no_subscription" | "quota_exceeded" | "free_trial";
export interface GateResult {
  allowed: boolean;
  reason?: GateReason;
  plan?: PlanId;
  limit?: number;
  used?: number;
  remaining?: number;
}

async function gate(userId: string, kind: UsageKind): Promise<GateResult> {
  const sub = await getSubscription(userId);

  // 有可用订阅 → 走套餐配额
  if (isUsable(sub)) {
    const plan = getPlan(sub!.plan);
    if (plan) {
      const limit = kind === "VIDEO" ? plan.quotas.videos : plan.quotas.images;
      const used = kind === "VIDEO" ? sub!.videosUsed : sub!.imagesUsed;
      const remaining = Math.max(0, limit - used);
      if (used >= limit) {
        return { allowed: false, reason: "quota_exceeded", plan: plan.id, limit, used, remaining: 0 };
      }
      return { allowed: true, plan: plan.id, limit, used, remaining };
    }
  }

  // 无订阅 → 走一次性免费试用配额;用完则要求购买套餐
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { freeVideosUsed: true, freeImagesUsed: true },
  });
  const limit = kind === "VIDEO" ? FREE_TRIAL.videos : FREE_TRIAL.images;
  const used = kind === "VIDEO" ? user?.freeVideosUsed ?? 0 : user?.freeImagesUsed ?? 0;
  const remaining = Math.max(0, limit - used);
  if (used < limit) {
    return { allowed: true, reason: "free_trial", limit, used, remaining };
  }
  // 免费额度已用完且无订阅 → 拦截,引导购买
  return { allowed: false, reason: "no_subscription", limit, used, remaining: 0 };
}

/** 视频任务闸门:需有可用订阅且视频配额未用尽(允许最后一次任务略微超额)。 */
export function canCreateVideo(userId: string): Promise<GateResult> {
  return gate(userId, "VIDEO");
}

// ── 升级差价计算 ──────────────────────────────────────────────────────────────
// 切换套餐只允许「升级」(目标月费更高)。差价按「原套餐剩余视频配额价值」抵扣:
//   原套餐剩余价值 = (原视频总数 - 已用视频数) / 原视频总数 × 原套餐月费
//   应付差价       = 新套餐月费 - 原套餐剩余价值
// 仅按视频配额折算(产品定义),金额一律以最小货币单位(分)计算,四舍五入到分。

/** 原套餐按未用视频比例折算的剩余价值(分)。已用 ≥ 总数则为 0。 */
export function computeRemainingValue(plan: Plan, videosUsed: number): number {
  const total = plan.quotas.videos;
  if (total <= 0) return 0;
  const remainingUnits = Math.max(0, total - videosUsed);
  return Math.round((remainingUnits / total) * plan.amountMinor);
}

export interface UpgradeQuote {
  isUpgrade: boolean; // 目标月费是否高于当前(只有升级才放行)
  remainingValue: number; // 原套餐剩余价值(分)
  amountDue: number; // 应付差价(分,>=0)
}

/** 由当前套餐 + 已用视频数 + 目标套餐算出升级差价。 */
export function computeUpgrade(currentPlan: Plan, videosUsed: number, targetPlan: Plan): UpgradeQuote {
  const remainingValue = computeRemainingValue(currentPlan, videosUsed);
  const isUpgrade = targetPlan.amountMinor > currentPlan.amountMinor;
  const amountDue = Math.max(0, targetPlan.amountMinor - remainingValue);
  return { isUpgrade, remainingValue, amountDue };
}

/** 图片任务闸门:需有可用订阅且图片配额未用尽。 */
export function canCreateImage(userId: string): Promise<GateResult> {
  return gate(userId, "IMAGE");
}

// ── 用量计量(任务完成后)────────────────────────────────────────────────────────

/** 在事务里增加当期用量 + 写 UsageEvent。靠 runId/imageRunId 的 @unique 保证幂等。 */
async function applyUsage(params: {
  userId: string;
  kind: UsageKind;
  quantity: number;
  runId?: string;
  imageRunId?: string;
  description: string;
  metadata?: Prisma.InputJsonValue;
}) {
  if (params.quantity <= 0) return null;
  return prisma.$transaction(async (tx) => {
    // 幂等:该任务已计过则直接返回原记录
    if (params.runId) {
      const ex = await tx.usageEvent.findUnique({ where: { runId: params.runId } });
      if (ex) return ex;
    }
    if (params.imageRunId) {
      const ex = await tx.usageEvent.findUnique({ where: { imageRunId: params.imageRunId } });
      if (ex) return ex;
    }
    // 增加用量:有可用订阅则计入当期套餐配额;否则计入账号一次性免费试用额度。
    const sub = await tx.subscription.findUnique({ where: { userId: params.userId } });
    if (isUsable(sub)) {
      await tx.subscription.update({
        where: { userId: params.userId },
        data:
          params.kind === "VIDEO"
            ? { videosUsed: { increment: params.quantity } }
            : { imagesUsed: { increment: params.quantity } },
      });
      // 付费消耗 + 客户被推荐 → 给伙伴计佣(同事务)
      const owner = await tx.user.findUnique({
        where: { id: params.userId },
        select: { referrerPartnerId: true },
      });
      if (owner?.referrerPartnerId) {
        await accrueCommissionTx(tx, {
          userId: params.userId,
          referrerPartnerId: owner.referrerPartnerId,
          kind: params.kind,
          quantity: params.quantity,
          runId: params.runId,
          imageRunId: params.imageRunId,
        });
      }
    } else {
      await tx.user.update({
        where: { id: params.userId },
        data:
          params.kind === "VIDEO"
            ? { freeVideosUsed: { increment: params.quantity } }
            : { freeImagesUsed: { increment: params.quantity } },
      });
    }
    return tx.usageEvent.create({
      data: {
        userId: params.userId,
        kind: params.kind,
        quantity: params.quantity,
        runId: params.runId,
        imageRunId: params.imageRunId,
        subscriptionId: sub?.id,
        periodStart: sub?.periodStart,
        description: params.description,
        metadata: params.metadata,
      },
    });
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

/** 视频 run 完成后计量:按生成秒数 / 15 向上取整,计入视频配额。 */
export async function recordVideoUsage(runId: string) {
  const run = await prisma.run.findUnique({ where: { id: runId }, select: { userId: true } });
  if (!run?.userId) return null; // 匿名 / 无归属:不计量
  const seconds = await videoBilledSeconds(runId);
  if (seconds <= 0) return null; // 没产出视频(如仅 understand 阶段):不计量
  const units = Math.ceil(seconds / VIDEO_SECONDS_PER_UNIT);
  return applyUsage({
    userId: run.userId,
    kind: "VIDEO",
    quantity: units,
    runId,
    description: `视频生成 ${seconds}s(${units} 个)`,
    metadata: { seconds, secondsPerUnit: VIDEO_SECONDS_PER_UNIT },
  });
}

/** 图片 run 完成后计量:按成功成图张数计入图片配额。 */
export async function recordImageUsage(imageRunId: string) {
  const run = await prisma.imageRun.findUnique({ where: { id: imageRunId }, select: { userId: true } });
  if (!run?.userId) return null;
  const okCount = await prisma.generatedImage.count({ where: { runId: imageRunId, status: "ok" } });
  if (okCount <= 0) return null;
  return applyUsage({
    userId: run.userId,
    kind: "IMAGE",
    quantity: okCount,
    imageRunId,
    description: `图片生成 ${okCount} 张`,
    metadata: { images: okCount },
  });
}

// ── 订阅生命周期(Stripe webhook 驱动)────────────────────────────────────────────

export interface SyncSubscriptionInput {
  userId: string;
  planId: PlanId;
  status: SubStatus;
  periodStart: Date;
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}

/** 用 Stripe 订阅对象的最新状态同步到本地(创建 / 续期 / 改套餐 / 取消标记)。
 *  幂等要点:按 userId upsert;当周期推进(periodStart 比库里更晚)时清零当期用量,
 *  同一周期内重复投递不会误清零。 */
export async function syncSubscription(input: SyncSubscriptionInput) {
  const existing = await prisma.subscription.findUnique({ where: { userId: input.userId } });
  const isNewPeriod = !existing || existing.periodStart.getTime() < input.periodStart.getTime();

  const data = {
    plan: input.planId,
    status: input.status,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    cancelAtPeriodEnd: input.cancelAtPeriodEnd,
    stripeCustomerId: input.stripeCustomerId ?? existing?.stripeCustomerId ?? null,
    stripeSubscriptionId: input.stripeSubscriptionId ?? existing?.stripeSubscriptionId ?? null,
    // 进入新周期则清零当期用量;同周期内只更新状态/标记,保留已用量
    ...(isNewPeriod ? { videosUsed: 0, imagesUsed: 0 } : {}),
  };

  return prisma.subscription.upsert({
    where: { userId: input.userId },
    update: data,
    create: { userId: input.userId, videosUsed: 0, imagesUsed: 0, ...data },
  });
}

/** 中国大陆套餐:一次性付款后发放「一个周期」的配额(不自动续费)。
 *  与订阅的区别:cancelAtPeriodEnd=true 且 stripeSubscriptionId=null —— 到 periodEnd
 *  自然失效,需用户再次购买;Stripe 侧无订阅对象,故不会被 customer.subscription.* 续期。
 *
 *  幂等:同一周期内用户无法再次发起中国大陆结账(checkout 的 ALREADY_SUBSCRIBED 守卫已挡),
 *  因此若库里已存在「同套餐、ACTIVE、无 stripeSubscriptionId、且未过期」的发放,即视为
 *  webhook 重复投递,原样返回不再重置用量。 */
export async function grantOneTimePeriod(input: {
  userId: string;
  planId: PlanId;
  stripeCustomerId?: string | null;
  months?: number;
}) {
  const existing = await prisma.subscription.findUnique({ where: { userId: input.userId } });
  if (
    existing &&
    existing.plan === input.planId &&
    existing.status === "ACTIVE" &&
    !existing.stripeSubscriptionId &&
    existing.periodEnd.getTime() > Date.now()
  ) {
    return existing; // 重复投递:已在当前发放周期内,跳过
  }

  const periodStart = new Date();
  const periodEnd = new Date(periodStart);
  periodEnd.setMonth(periodEnd.getMonth() + (input.months ?? 1));

  const data = {
    plan: input.planId,
    status: "ACTIVE" as SubStatus,
    periodStart,
    periodEnd,
    cancelAtPeriodEnd: true, // 一次性购买:不自动续费
    stripeCustomerId: input.stripeCustomerId ?? existing?.stripeCustomerId ?? null,
    stripeSubscriptionId: null, // 无 Stripe 订阅对象
    videosUsed: 0,
    imagesUsed: 0,
  };

  return prisma.subscription.upsert({
    where: { userId: input.userId },
    update: data,
    create: { userId: input.userId, ...data },
  });
}

/** 升级落地:把本地订阅切到新套餐并把当期配额重置满额(用量归零)。
 *  幂等:由调用方在 webhook 里先做「已是目标套餐 / 非升级则跳过」的守卫。 */
export async function applyUpgrade(userId: string, toPlanId: PlanId) {
  return prisma.subscription.update({
    where: { userId },
    data: { plan: toPlanId, videosUsed: 0, imagesUsed: 0 },
  });
}

/** Stripe 订阅被彻底删除:置为 CANCELED(配额随即失效)。按 stripeSubscriptionId 定位。 */
export async function markSubscriptionCanceled(stripeSubscriptionId: string) {
  const sub = await prisma.subscription.findUnique({ where: { stripeSubscriptionId } });
  if (!sub) return null;
  return prisma.subscription.update({
    where: { id: sub.id },
    data: { status: "CANCELED", cancelAtPeriodEnd: true },
  });
}

// ── 账号页:订阅 + 配额概览 ─────────────────────────────────────────────────────

/** 当前账号的订阅 + 配额 + 最近用量明细(给账号中心渲染)。 */
export async function getSubscriptionStatus(userId: string) {
  const [user, sub, usage] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        name: true,
        image: true,
        createdAt: true,
        emailVerified: true,
        freeVideosUsed: true,
        freeImagesUsed: true,
      },
    }),
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.usageEvent.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  const plan: Plan | undefined = getPlan(sub?.plan);
  const usable = isUsable(sub);

  // 一次性免费试用剩余(无订阅时给账号页/前端展示)
  const freeTrial = {
    videos: {
      limit: FREE_TRIAL.videos,
      used: user?.freeVideosUsed ?? 0,
      remaining: Math.max(0, FREE_TRIAL.videos - (user?.freeVideosUsed ?? 0)),
    },
    images: {
      limit: FREE_TRIAL.images,
      used: user?.freeImagesUsed ?? 0,
      remaining: Math.max(0, FREE_TRIAL.images - (user?.freeImagesUsed ?? 0)),
    },
  };

  return { user, subscription: sub, plan, usable, usage, freeTrial };
}
