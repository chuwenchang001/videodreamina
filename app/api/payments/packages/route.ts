import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { PLANS, planFeatureLines } from "@backend/billing/plans.js";
import { paymentMethodsForMarket, getPaymentProvider } from "@backend/payments/index.js";
import { getCurrentUser } from "@backend/auth/server.js";
import { getByomStatus } from "@backend/billing/byom.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 订阅套餐目录(供套餐选择 UI 渲染)。返回 3 个套餐(价格/配额/功能清单)+ 当前 market
// 可用的支付渠道。订阅目前仅 Stripe 支持;available 标注该套餐是否可下单
// (需 Stripe 已配置且套餐配了对应 Price)。
export async function GET() {
  const market = (await cookies()).get("vd_market")?.value ?? null;
  const stripeConfigured = getPaymentProvider("stripe").isConfigured();

  // BYOM 账号:只展示 BYOM 专属套餐(Video Service Offer),隐藏 Starter/Growth/Pro。
  // 非 BYOM / 未登录账号:只展示普通套餐,隐藏 BYOM 专属套餐。
  const user = await getCurrentUser();
  const isByom = user ? (await getByomStatus(user.sub)).enabled : false;
  const visiblePlans = PLANS.filter((p) => (isByom ? !!p.byomOnly : !p.byomOnly));

  const methods = paymentMethodsForMarket(market).map((m) => ({
    method: m,
    configured: getPaymentProvider(m).isConfigured(),
    // 订阅仅 Stripe 实现;支付宝/微信为一次性渠道,暂不支持订阅
    supportsSubscription: m === "stripe",
  }));

  const plans = visiblePlans.map((p) => ({
    id: p.id,
    name: p.name,
    amountMinor: p.amountMinor,
    currency: p.currency,
    interval: p.interval,
    quotas: p.quotas,
    features: p.features,
    byomOnly: p.byomOnly ?? false,
    recommended: p.recommended ?? false,
    featureLines: planFeatureLines(p),
    // 可下单:Stripe 已配置 且 该套餐配了循环 Price(国际区,自动续费)
    available: stripeConfigured && Boolean(p.stripePriceId),
    // 中国大陆区可下单:Stripe 已配置 且 该套餐配了一次性 Price(不续费)
    availableCn: stripeConfigured && Boolean(p.stripePriceIdCn),
  }));

  return NextResponse.json({ plans, methods });
}
