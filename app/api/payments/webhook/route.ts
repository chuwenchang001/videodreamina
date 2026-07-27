import { NextResponse } from "next/server";
import { getPaymentProvider } from "@backend/payments/index.js";
import { getPlan, getPlanByPriceId } from "@backend/billing/plans.js";
import {
  mapStripeStatus,
  syncSubscription,
  markSubscriptionCanceled,
  getSubscription,
  applyUpgrade,
  grantOneTimePeriod,
} from "@backend/billing/subscription.js";

export const runtime = "nodejs";
// 必须拿到未经解析的原始 body 做验签,禁止任何缓存/静态化
export const dynamic = "force-dynamic";

// Stripe 异步回调端点。事件选 customer.subscription.created/updated/deleted。
// 流程:读原始 body → 验签 → 按订阅最新状态同步本地 Subscription
// (创建/续期/改套餐/取消)。续期(周期推进)时清零当期配额用量;同周期内重复投递幂等。
export async function POST(req: Request) {
  const provider = getPaymentProvider("stripe");

  // 验签需要逐字节原文,不能用 req.json()
  const rawBody = await req.text();
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => (headers[k] = v));

  let event;
  try {
    event = await provider.verifyWebhook(rawBody, headers);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `signature verification failed: ${msg}` }, { status: 400 });
  }

  // 升级差价付款完成:把订阅切到新套餐(关闭 Stripe proration)+ 本地切套餐并重置配额。
  if (event.kind === "upgrade_payment") {
    const target = getPlan(event.toPlan);
    if (!event.userId || !target || !event.stripeSubscriptionId) {
      console.error("[stripe webhook] upgrade event missing data", event.eventId, {
        userId: event.userId,
        toPlan: event.toPlan,
        hasSub: !!event.stripeSubscriptionId,
      });
      return NextResponse.json({ received: true, ignored: "missing data" });
    }
    try {
      const sub = await getSubscription(event.userId);
      if (!sub) return NextResponse.json({ received: true, ignored: "no subscription" });
      // 幂等:已是目标套餐则视为处理过
      if (sub.plan === target.id) return NextResponse.json({ received: true, alreadyUpgraded: true });
      // 升级守卫:目标必须比当前贵(挡住过期/重投的非升级事件,避免误切回旧套餐)
      const current = getPlan(sub.plan);
      if (!current || target.amountMinor <= current.amountMinor) {
        return NextResponse.json({ received: true, ignored: "not an upgrade" });
      }
      const provider2 = getPaymentProvider("stripe");
      await provider2.switchSubscriptionPrice?.(event.stripeSubscriptionId, target.stripePriceId!);
      await applyUpgrade(event.userId, target.id);
      return NextResponse.json({ received: true, upgraded: true, plan: target.id });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[stripe webhook] upgrade failed", event.eventId, msg);
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }

  // 一次性套餐付款完成 → 发放一年配额(不自动续费)。
  if (event.kind === "oneoff_plan") {
    const plan = getPlan(event.planId) ?? getPlanByPriceId(event.priceId);
    if (!event.userId || !plan) {
      console.error("[stripe webhook] oneoff_plan event missing data", event.eventId, {
        userId: event.userId,
        planId: event.planId,
        priceId: event.priceId,
      });
      return NextResponse.json({ received: true, ignored: "missing data" });
    }
    try {
      const sub = await grantOneTimePeriod({
        userId: event.userId,
        planId: plan.id,
        stripeCustomerId: event.stripeCustomerId ?? null,
        months: 12, // 一次性套餐:有效期一年
      });
      return NextResponse.json({ received: true, granted: true, subscriptionId: sub.id });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[stripe webhook] oneoff grant failed", event.eventId, msg);
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }

  // 其它非订阅事件直接确认收到
  if (event.kind !== "subscription") {
    return NextResponse.json({ received: true, ignored: true });
  }

  // 订阅被删除 → 置为 CANCELED
  if (event.action === "deleted") {
    try {
      await markSubscriptionCanceled(event.stripeSubscriptionId);
      return NextResponse.json({ received: true, canceled: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[stripe webhook] cancel failed", event.stripeSubscriptionId, msg);
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }

  // upsert(创建/更新/续期):需要 userId + 套餐 + 周期
  const userId = event.userId;
  const plan = getPlan(event.planId) ?? getPlanByPriceId(event.priceId);
  if (!userId || !plan || !event.periodStart || !event.periodEnd) {
    // 元数据/周期缺失:确认收到避免无限重试,但记日志便于排查
    console.error("[stripe webhook] subscription event missing data", event.stripeSubscriptionId, {
      userId,
      planId: event.planId,
      priceId: event.priceId,
      hasPeriod: !!event.periodStart && !!event.periodEnd,
    });
    return NextResponse.json({ received: true, ignored: "missing data" });
  }

  try {
    const sub = await syncSubscription({
      userId,
      planId: plan.id,
      status: mapStripeStatus(event.stripeStatus),
      periodStart: event.periodStart,
      periodEnd: event.periodEnd,
      cancelAtPeriodEnd: event.cancelAtPeriodEnd ?? false,
      stripeCustomerId: event.stripeCustomerId ?? null,
      stripeSubscriptionId: event.stripeSubscriptionId,
    });
    return NextResponse.json({ received: true, synced: true, subscriptionId: sub.id });
  } catch (e) {
    // 落库失败 → 500,Stripe 重试;syncSubscription 幂等保证不会重复入账/清零
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[stripe webhook] sync failed", event.stripeSubscriptionId, msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
