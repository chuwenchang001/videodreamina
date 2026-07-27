import Stripe from "stripe";
import {
  type CheckoutRequest,
  type CheckoutResult,
  type PaymentProvider,
  type WebhookEvent,
} from "./types.js";

// Stripe 对接。计费走「真订阅」:createCheckout 用 mode=subscription 建 Checkout Session
// (绑定套餐对应的循环 Price),前端跳过去付款;之后 Stripe 以 customer.subscription.*
// 回调驱动本地订阅状态(创建/续期/改套餐/取消)。客户自助管理走 Billing Portal。
// 凭证:STRIPE_SECRET_KEY(建 session / 验签 SDK)、STRIPE_WEBHOOK_SECRET(验签密钥)。
export class StripeProvider implements PaymentProvider {
  readonly method = "stripe" as const;

  private _client: Stripe | null = null;

  private client(): Stripe {
    if (!this._client) {
      const key = process.env.STRIPE_SECRET_KEY;
      if (!key) throw new Error("STRIPE_SECRET_KEY 未配置");
      this._client = new Stripe(key);
    }
    return this._client;
  }

  isConfigured(): boolean {
    return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    const mode = req.mode ?? "payment";

    if (mode === "subscription") {
      if (!req.priceId) throw new Error("订阅结账缺少 priceId(套餐未配置 Stripe Price)");
      const session = await this.client().checkout.sessions.create({
        mode: "subscription",
        line_items: [{ price: req.priceId, quantity: 1 }],
        // 复用已有客户(改套餐/复购),否则用邮箱预填新建客户
        customer: req.customerId || undefined,
        customer_email: req.customerId ? undefined : req.customerEmail || undefined,
        client_reference_id: req.orderId || undefined,
        // 元数据同时挂到 session 与订阅对象:订阅对象的 metadata 会回带到所有
        // customer.subscription.* 事件,据此知道这条订阅属于哪个 user/plan。
        metadata: req.metadata ?? {},
        subscription_data: { metadata: req.metadata ?? {} },
        success_url: req.returnUrl
          ? `${req.returnUrl}?status=success&session_id={CHECKOUT_SESSION_ID}`
          : undefined,
        cancel_url: req.returnUrl ? `${req.returnUrl}?status=cancel` : undefined,
      });
      return { method: this.method, orderId: req.orderId, redirectUrl: session.url ?? undefined, raw: session };
    }

    // 一次性付款。两种取价方式:
    //  · 传了 priceId(如中国大陆套餐的一次性 Price)→ 直接用该 Price 下单;
    //  · 否则用 amountMinor 临时定价(升级补差价场景)。
    const line_item = req.priceId
      ? { price: req.priceId, quantity: 1 }
      : {
          quantity: 1,
          price_data: {
            currency: req.currency ?? "usd",
            unit_amount: req.amountMinor ?? 0,
            product_data: { name: req.subject ?? "Payment" },
          },
        };
    const session = await this.client().checkout.sessions.create({
      mode: "payment",
      line_items: [line_item],
      // 复用已有客户;否则用邮箱预填,并强制建客户(便于后续对账 / 客户门户)
      customer: req.customerId || undefined,
      customer_email: req.customerId ? undefined : req.customerEmail || undefined,
      ...(req.customerId ? {} : { customer_creation: "always" as const }),
      client_reference_id: req.orderId || undefined,
      metadata: req.metadata ?? {},
      success_url: req.returnUrl
        ? `${req.returnUrl}?status=success&session_id={CHECKOUT_SESSION_ID}`
        : undefined,
      cancel_url: req.returnUrl ? `${req.returnUrl}?status=cancel` : undefined,
    });
    return { method: this.method, orderId: req.orderId, redirectUrl: session.url ?? undefined, raw: session };
  }

  /** 客户自助门户:改套餐 / 取消 / 更新支付方式。 */
  async createPortalSession(customerId: string, returnUrl: string): Promise<{ url: string }> {
    const session = await this.client().billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });
    return { url: session.url };
  }

  async verifyWebhook(rawBody: string, headers: Record<string, string>): Promise<WebhookEvent> {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET 未配置");
    const sig = headers["stripe-signature"] ?? headers["Stripe-Signature"];
    if (!sig) throw new Error("缺少 stripe-signature 头");

    // 验签(防伪造);失败抛错,由路由返回 400
    const event = this.client().webhooks.constructEvent(rawBody, sig, secret);

    // 订阅生命周期:创建 / 更新(续期、改套餐、取消标记)/ 删除。
    if (event.type.startsWith("customer.subscription.")) {
      const sub = event.data.object as Stripe.Subscription;
      const action = event.type === "customer.subscription.deleted" ? "deleted" : "upsert";
      const item = sub.items?.data?.[0];
      // 周期字段:新版 API 在订阅项上,旧版在订阅本体上;两处都兜底。
      const periodStartSec =
        (sub as any).current_period_start ?? (item as any)?.current_period_start;
      const periodEndSec = (sub as any).current_period_end ?? (item as any)?.current_period_end;
      const metadata = (sub.metadata as Record<string, string>) ?? {};
      return {
        kind: "subscription",
        method: this.method,
        eventId: event.id,
        action,
        userId: metadata.userId,
        planId: metadata.planId,
        priceId: item?.price?.id,
        stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
        stripeSubscriptionId: sub.id,
        stripeStatus: sub.status,
        periodStart: periodStartSec ? new Date(periodStartSec * 1000) : undefined,
        periodEnd: periodEndSec ? new Date(periodEndSec * 1000) : undefined,
        cancelAtPeriodEnd: sub.cancel_at_period_end ?? false,
        metadata,
        raw: event,
      };
    }

    // 升级差价的一次性付款完成:据 metadata 把订阅切到新套餐。
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const s = event.data.object as Stripe.Checkout.Session;
      const md = (s.metadata as Record<string, string>) ?? {};
      const paid = s.payment_status === "paid" || s.payment_status === "no_payment_required";
      if (s.mode === "payment" && md.kind === "upgrade" && paid) {
        return {
          kind: "upgrade_payment",
          method: this.method,
          eventId: event.id,
          userId: md.userId,
          toPlan: md.toPlan,
          stripeSubscriptionId: md.stripeSubscriptionId,
          raw: event,
        };
      }
      // 中国大陆套餐的一次性付款完成 → 发放一个周期配额(不续费)。
      if (s.mode === "payment" && md.kind === "cn_plan" && paid) {
        return {
          kind: "oneoff_plan",
          method: this.method,
          eventId: event.id,
          userId: md.userId,
          planId: md.planId,
          priceId: md.priceId || undefined,
          stripeCustomerId: typeof s.customer === "string" ? s.customer : s.customer?.id ?? null,
          raw: event,
        };
      }
    }

    // 其它事件(订阅续期由 customer.subscription.* 驱动):忽略。
    return { kind: "ignore", method: this.method, eventId: event.id, raw: event };
  }

  /** 把现有订阅的价格切到 newPriceId,关闭 Stripe 自带 proration(差价已单独收取)。 */
  async switchSubscriptionPrice(
    stripeSubscriptionId: string,
    newPriceId: string
  ): Promise<{ switched: boolean }> {
    const sub = await this.client().subscriptions.retrieve(stripeSubscriptionId);
    const item = sub.items?.data?.[0];
    if (!item) throw new Error("订阅无价格项,无法切换");
    if (item.price?.id === newPriceId) return { switched: false }; // 已是该 Price,幂等跳过
    await this.client().subscriptions.update(stripeSubscriptionId, {
      items: [{ id: item.id, price: newPriceId }],
      proration_behavior: "none",
    });
    return { switched: true };
  }
}
