import {
  PaymentNotImplementedError,
  type CheckoutRequest,
  type CheckoutResult,
  type PaymentProvider,
  type WebhookEvent,
} from "./types.js";

// 支付宝(桩实现)。真实对接需:appId、应用私钥、支付宝公钥(验签),
// 走 alipay.trade.page.pay(网页跳转)或 precreate(扫码)。
export class AlipayProvider implements PaymentProvider {
  readonly method = "alipay" as const;

  isConfigured(): boolean {
    return Boolean(process.env.ALIPAY_APP_ID && process.env.ALIPAY_PRIVATE_KEY && process.env.ALIPAY_PUBLIC_KEY);
  }

  async createCheckout(_req: CheckoutRequest): Promise<CheckoutResult> {
    // TODO: 用 alipay-sdk 生成 page.pay 跳转链接或 precreate 二维码
    throw new PaymentNotImplementedError(this.method, "createCheckout");
  }

  async verifyWebhook(_rawBody: string, _headers: Record<string, string>): Promise<WebhookEvent> {
    // TODO: 验签(支付宝公钥)→ 解析 trade_status → 标准化
    throw new PaymentNotImplementedError(this.method, "verifyWebhook");
  }
}
