// ── 支付抽象层 ───────────────────────────────────────────────────────────────
// 一个统一接口,三个实现(支付宝 / 微信 / Stripe)。哪个 market 用哪几个由
// markets 配置决定,业务/UI 只面向接口,不关心具体渠道。
// 计费已切换为「按月订阅」:Stripe 走 mode=subscription(recurring price),回调以
// customer.subscription.* 驱动本地订阅状态。alipay/wechat 暂为桩实现。

import type { PaymentMethod } from "../config/markets.js";

export interface CheckoutRequest {
  method: PaymentMethod;
  /** 业务订单号(对账用;订阅场景可用 `${userId}:${planId}`) */
  orderId: string;
  /** 结账模式:一次性付款 / 订阅(默认 payment) */
  mode?: "payment" | "subscription";
  /** Price id。订阅模式必填(循环 Price);一次性付款模式可选:
   *  传了就用该「一次性 Price」结账(如中国大陆套餐),否则用 amountMinor 临时定价。 */
  priceId?: string;
  /** 一次性付款且未传 priceId 时:最小货币单位金额(如分) */
  amountMinor?: number;
  currency?: string;
  subject?: string;
  /** 预填客户邮箱(便于 Stripe 关联客户) */
  customerEmail?: string;
  /** 已有 Stripe 客户 id(复购/改套餐时复用,避免重复建客户) */
  customerId?: string;
  /** 完成/取消后的回跳地址 */
  returnUrl?: string;
  /** 透传业务上下文(userId / planId 等),回调时回带 */
  metadata?: Record<string, string>;
}

export interface CheckoutResult {
  method: PaymentMethod;
  orderId: string;
  redirectUrl?: string; // 托管收银台跳转(Stripe Checkout / Alipay 网页)
  qrCode?: string; // 微信/支付宝扫码
  clientSecret?: string; // Stripe PaymentIntent(前端 SDK)
  raw?: unknown;
}

// 标准化后的回调事件:订阅生命周期 or 忽略。
export interface SubscriptionWebhookEvent {
  kind: "subscription";
  method: PaymentMethod;
  /** provider 侧事件 id(排查/幂等参考) */
  eventId: string;
  /** upsert:创建/更新/续期(用最新状态同步本地);deleted:订阅被删除 */
  action: "upsert" | "deleted";
  /** 订阅归属用户(来自 subscription.metadata.userId) */
  userId?: string;
  /** 套餐 id(来自 metadata.planId) */
  planId?: string;
  /** 首个订阅项的 Price id(用于反查套餐,兜底 planId) */
  priceId?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId: string;
  /** provider 原始订阅状态(如 Stripe 的 active/past_due/...) */
  stripeStatus: string;
  periodStart?: Date;
  periodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
  metadata?: Record<string, string>;
  raw?: unknown;
}

// 升级差价的一次性付款完成(mode=payment 的 Checkout)。付成后路由据此把订阅切到新套餐。
export interface UpgradePaymentWebhookEvent {
  kind: "upgrade_payment";
  method: PaymentMethod;
  eventId: string;
  userId?: string;
  toPlan?: string;
  stripeSubscriptionId?: string;
  raw?: unknown;
}

// 中国大陆套餐的一次性付款完成(mode=payment + 一次性 Price)。付成后路由据此
// 「发放一个周期的套餐配额(不自动续费)」。不会产生 Stripe 订阅对象,故无 subscriptionId。
export interface OneoffPlanWebhookEvent {
  kind: "oneoff_plan";
  method: PaymentMethod;
  eventId: string;
  userId?: string;
  planId?: string;
  /** 一次性付款命中的 Price id(用于反查套餐,兜底 planId) */
  priceId?: string;
  stripeCustomerId?: string | null;
  raw?: unknown;
}

export interface IgnoredWebhookEvent {
  kind: "ignore";
  method: PaymentMethod;
  eventId?: string;
  raw?: unknown;
}

export type WebhookEvent =
  | SubscriptionWebhookEvent
  | UpgradePaymentWebhookEvent
  | OneoffPlanWebhookEvent
  | IgnoredWebhookEvent;

export interface PaymentProvider {
  readonly method: PaymentMethod;
  /** 凭证是否齐备(env 配好了才算 configured;桩实现据此返回 501) */
  isConfigured(): boolean;
  /** 发起支付/订阅,返回前端继续所需信息 */
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  /** 校验并解析异步回调(验签);返回标准化事件 */
  verifyWebhook(rawBody: string, headers: Record<string, string>): Promise<WebhookEvent>;
  /** 客户自助门户(改套餐 / 取消订阅 / 更新卡)。仅订阅渠道实现。 */
  createPortalSession?(customerId: string, returnUrl: string): Promise<{ url: string }>;
  /** 把现有订阅切到新 Price(关闭 Stripe 自带 proration;差价已单独收取)。仅订阅渠道实现。
   *  返回 switched=false 表示订阅当前已是该 Price(幂等,无需再切)。 */
  switchSubscriptionPrice?(
    stripeSubscriptionId: string,
    newPriceId: string
  ): Promise<{ switched: boolean }>;
}

/** 桩实现未接 SDK 时抛出,路由据此返回 501。 */
export class PaymentNotImplementedError extends Error {
  constructor(public method: PaymentMethod, action: string) {
    super(`Payment provider "${method}" ${action} not implemented yet (stub). Configure credentials and wire the SDK.`);
    this.name = "PaymentNotImplementedError";
  }
}
