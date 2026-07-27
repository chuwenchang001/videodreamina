import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@backend/auth/server.js";
import { getPaymentProvider } from "@backend/payments/index.js";
import { PaymentNotImplementedError } from "@backend/payments/types.js";
import { getPlan, priceIdForRegion, normalizeRegion } from "@backend/billing/plans.js";
import { getSubscription, isUsable } from "@backend/billing/subscription.js";
import { getByomStatus } from "@backend/billing/byom.js";
import type { PaymentMethod } from "@backend/config/markets.js";

export const runtime = "nodejs";

// 发起订阅结账。安全要点:套餐价格/配额/Price 全部由服务端套餐目录决定,前端只传
// planId(+ method,默认 stripe)。订阅目前仅 Stripe 支持。
// 流程:登录校验 → market 允许该渠道? → 取套餐(需配了 Stripe Price)→
// 复用已有 Stripe 客户(若有订阅)→ provider.createCheckout(subscription 模式,
// metadata 带 userId/planId)→ 返回 redirectUrl;订阅状态由 webhook 异步落库。
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const market = (await cookies()).get("vd_market")?.value ?? null;
    const body = (await req.json().catch(() => ({}))) as {
      method?: PaymentMethod;
      planId?: string;
      region?: string;
    };
    const method = body.method ?? "stripe";
    // 已统一为「中国大陆」一次性套餐:单次付费、有效期一年、不自动续费。不再区分国际/大陆,
    // 一律用 stripePriceIdCn 走一次性结账(忽略客户端传入的 region,防止绕过)。
    const region = normalizeRegion("cn");

    if (method !== "stripe") {
      // 套餐购买仅支持 Stripe(支付宝/微信为一次性渠道)
      return NextResponse.json({ error: "套餐购买仅支持 Stripe 渠道", code: "SUBSCRIPTION_UNSUPPORTED" }, { status: 400 });
    }

    const plan = getPlan(body.planId);
    if (!plan) return NextResponse.json({ error: "unknown plan" }, { status: 400 });
    // BYOM 专属套餐:仅被打标签的账号可购买,普通账号一律拒绝(防绕过前端直接调接口)。
    if (plan.byomOnly) {
      const byom = await getByomStatus(user.sub);
      if (!byom.enabled) {
        return NextResponse.json(
          { error: "该套餐仅对自带模型(BYOM)账号开放", code: "BYOM_ONLY" },
          { status: 403 }
        );
      }
    }
    const priceId = priceIdForRegion(plan, region);
    if (!priceId) {
      return NextResponse.json(
        { error: `plan "${plan.id}" 在 ${region} 区未配置 Stripe Price`, configured: false },
        { status: 501 }
      );
    }

    const provider = getPaymentProvider(method);
    if (!provider.isConfigured()) {
      return NextResponse.json(
        { error: `payment provider "${method}" not configured (missing credentials)`, configured: false },
        { status: 501 }
      );
    }

    // 已有生效订阅 → 不能再新建一条(会重复扣款),应走升级接口 /api/payments/switch
    const existing = await getSubscription(user.sub);
    if (isUsable(existing)) {
      return NextResponse.json(
        { error: "已有生效订阅,请通过「切换套餐」升级", code: "ALREADY_SUBSCRIBED" },
        { status: 409 }
      );
    }

    const result =
      region === "cn"
        ? // 一次性付款(不续费),付成后由 webhook(kind=cn_plan)发放一年配额。
          await provider.createCheckout({
            method,
            mode: "payment",
            priceId,
            orderId: `${user.sub}:${plan.id}:cn`,
            currency: plan.currency,
            subject: `${plan.name}(一次性 · 有效期一年)`,
            customerId: existing?.stripeCustomerId ?? undefined,
            customerEmail: user.email,
            returnUrl: `${process.env.APP_URL}/account`,
            metadata: {
              kind: "cn_plan",
              userId: user.sub,
              planId: plan.id,
              priceId,
              region,
              market: market ?? "",
            },
          })
        : // 国际:真订阅(自动续费),状态由 customer.subscription.* 驱动落库。
          await provider.createCheckout({
            method,
            mode: "subscription",
            priceId,
            orderId: `${user.sub}:${plan.id}`,
            currency: plan.currency,
            subject: `${plan.name} 订阅`,
            customerId: existing?.stripeCustomerId ?? undefined,
            customerEmail: user.email,
            returnUrl: `${process.env.APP_URL}/account`,
            // webhook 回带:据此知道这条订阅属于哪个 user / 哪个套餐
            metadata: {
              userId: user.sub,
              planId: plan.id,
              region,
              market: market ?? "",
            },
          });
    return NextResponse.json({ ok: true, redirectUrl: result.redirectUrl, orderId: result.orderId });
  } catch (e) {
    if (e instanceof PaymentNotImplementedError) {
      return NextResponse.json({ error: e.message, implemented: false }, { status: 501 });
    }
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
