import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { getPaymentProvider } from "@backend/payments/index.js";
import { getSubscription } from "@backend/billing/subscription.js";

export const runtime = "nodejs";

// Stripe 客户自助门户:改套餐 / 取消订阅 / 更新支付方式。
// 需要用户已有订阅(带 stripeCustomerId)。返回 portal url,前端跳转。
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const sub = await getSubscription(user.sub);
    if (!sub?.stripeCustomerId) {
      return NextResponse.json({ error: "暂无可管理的订阅", code: "NO_SUBSCRIPTION" }, { status: 400 });
    }

    const provider = getPaymentProvider("stripe");
    if (!provider.isConfigured() || !provider.createPortalSession) {
      return NextResponse.json({ error: "客户门户未开通", configured: false }, { status: 501 });
    }

    const { url } = await provider.createPortalSession(
      sub.stripeCustomerId,
      `${process.env.APP_URL}/account`
    );
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
