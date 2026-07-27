import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { getPaymentProvider } from "@backend/payments/index.js";
import { PLANS, getPlan } from "@backend/billing/plans.js";
import { getSubscription, isUsable, computeUpgrade } from "@backend/billing/subscription.js";
import { getByomStatus } from "@backend/billing/byom.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 升级换套餐(只允许升级,不允许降级)。差价按「原套餐剩余视频配额价值」抵扣:
//   原剩余价值 = (原视频总数 - 已用) / 原视频总数 × 原月费;  应付 = 新月费 - 原剩余价值
//
// GET  预览:返回当前套餐 + 每个套餐的可切换性与应付差价(给套餐弹窗渲染)。
// POST 执行:校验为升级 → 开一次性 Checkout 收差价 → 付成后 webhook 把订阅切到新套餐。

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const sub = await getSubscription(user.sub);
  if (!isUsable(sub)) return NextResponse.json({ hasSubscription: false });

  const current = getPlan(sub!.plan);
  if (!current) return NextResponse.json({ hasSubscription: false });

  // 只在账号对应的套餐集合内提供切换:BYOM 账号只看 BYOM 套餐,普通账号只看普通套餐。
  const isByom = (await getByomStatus(user.sub)).enabled;
  const candidatePlans = PLANS.filter((p) => (isByom ? !!p.byomOnly : !p.byomOnly));

  const options = candidatePlans.map((p) => {
    const isCurrent = p.id === current.id;
    const { isUpgrade, remainingValue, amountDue } = computeUpgrade(current, sub!.videosUsed, p);
    return {
      planId: p.id,
      isCurrent,
      // 可切换 = 是升级 且 配了 Stripe Price
      allowed: isUpgrade && Boolean(p.stripePriceId),
      amountDue: isUpgrade ? amountDue : null,
      remainingValue,
    };
  });

  return NextResponse.json({
    hasSubscription: true,
    currentPlan: current.id,
    videosUsed: sub!.videosUsed,
    options,
  });
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const sub = await getSubscription(user.sub);
    if (!isUsable(sub)) {
      return NextResponse.json({ error: "无生效订阅,请直接订阅", code: "NO_SUBSCRIPTION" }, { status: 400 });
    }
    if (!sub!.stripeSubscriptionId) {
      return NextResponse.json({ error: "订阅未完成初始化,稍后再试", code: "SUB_NOT_READY" }, { status: 409 });
    }

    const body = (await req.json().catch(() => ({}))) as { planId?: string };
    const current = getPlan(sub!.plan);
    const target = getPlan(body.planId);
    if (!current || !target) return NextResponse.json({ error: "unknown plan" }, { status: 400 });
    // BYOM 专属套餐:仅被打标签的账号可切入,防非 BYOM 账号绕过前端直接升级到该套餐。
    if (target.byomOnly) {
      const byom = await getByomStatus(user.sub);
      if (!byom.enabled) {
        return NextResponse.json({ error: "该套餐仅对自带模型(BYOM)账号开放", code: "BYOM_ONLY" }, { status: 403 });
      }
    }
    if (!target.stripePriceId) {
      return NextResponse.json({ error: `plan "${target.id}" 未配置 Stripe Price` }, { status: 501 });
    }

    // 只允许升级:目标月费必须高于当前套餐
    if (target.amountMinor <= current.amountMinor) {
      return NextResponse.json(
        { error: "只能升级到更高价套餐,不支持降级", code: "DOWNGRADE_NOT_ALLOWED" },
        { status: 400 }
      );
    }

    const { amountDue, remainingValue } = computeUpgrade(current, sub!.videosUsed, target);

    const provider = getPaymentProvider("stripe");
    if (!provider.isConfigured()) {
      return NextResponse.json({ error: "支付渠道未配置", configured: false }, { status: 501 });
    }

    const result = await provider.createCheckout({
      method: "stripe",
      mode: "payment",
      orderId: `${user.sub}:upgrade:${target.id}`,
      amountMinor: amountDue,
      currency: target.currency,
      subject: `升级到 ${target.name}(差价)`,
      customerId: sub!.stripeCustomerId ?? undefined,
      customerEmail: user.email,
      returnUrl: `${process.env.APP_URL}/account`,
      // webhook 据此把订阅切到新套餐(收款金额以 amountMinor 为准,不信前端)
      metadata: {
        kind: "upgrade",
        userId: user.sub,
        fromPlan: current.id,
        toPlan: target.id,
        stripeSubscriptionId: sub!.stripeSubscriptionId,
      },
    });

    return NextResponse.json({
      ok: true,
      redirectUrl: result.redirectUrl,
      amountDue,
      remainingValue,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
