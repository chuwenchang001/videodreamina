// 支付 provider 注册表 + 按 market 取可用渠道。业务只通过这里拿 provider。
import { getMarketConfig, type PaymentMethod } from "../config/markets.js";
import type { PaymentProvider } from "./types.js";
import { AlipayProvider } from "./alipay.js";
import { WechatPayProvider } from "./wechat.js";
import { StripeProvider } from "./stripe.js";

const PROVIDERS: Record<PaymentMethod, PaymentProvider> = {
  alipay: new AlipayProvider(),
  wechat: new WechatPayProvider(),
  stripe: new StripeProvider(),
};

export function getPaymentProvider(method: PaymentMethod): PaymentProvider {
  return PROVIDERS[method];
}

/** 某 market 启用的支付渠道(供结账 UI 渲染)。 */
export function paymentMethodsForMarket(market?: string | null): PaymentMethod[] {
  return getMarketConfig(market).paymentMethods;
}

/** 校验某 market 是否允许用该渠道(防止前端越权传 method)。 */
export function isMethodAllowed(market: string | null | undefined, method: PaymentMethod): boolean {
  return paymentMethodsForMarket(market).includes(method);
}

export * from "./types.js";
