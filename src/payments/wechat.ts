import {
  PaymentNotImplementedError,
  type CheckoutRequest,
  type CheckoutResult,
  type PaymentProvider,
  type WebhookEvent,
} from "./types.js";

// 微信支付(桩实现)。真实对接需:mchId、APIv3 密钥、商户证书序列号 + 私钥,
// 走 Native(扫码)或 JSAPI/H5。回调用 APIv3 验签 + 解密。
export class WechatPayProvider implements PaymentProvider {
  readonly method = "wechat" as const;

  isConfigured(): boolean {
    return Boolean(
      process.env.WECHATPAY_MCH_ID &&
        process.env.WECHATPAY_API_V3_KEY &&
        process.env.WECHATPAY_PRIVATE_KEY &&
        process.env.WECHATPAY_SERIAL_NO
    );
  }

  async createCheckout(_req: CheckoutRequest): Promise<CheckoutResult> {
    // TODO: 调 Native 下单 → 返回 code_url(二维码)
    throw new PaymentNotImplementedError(this.method, "createCheckout");
  }

  async verifyWebhook(_rawBody: string, _headers: Record<string, string>): Promise<WebhookEvent> {
    // TODO: APIv3 验签 + AES-GCM 解密 resource → 标准化
    throw new PaymentNotImplementedError(this.method, "verifyWebhook");
  }
}
