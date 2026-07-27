// ── 订阅套餐目录 ──────────────────────────────────────────────────────────────
// 计费模型:按月订阅,3 个套餐(Starter / Growth / Pro)。每个套餐给一份「当期配额」
// (广告视频数 + 广告图片数)与若干功能位(1080P 导出等)。定价的真相在服务端:前端
// 结账只传 planId,金额/配额/到账周期都由这里决定,绝不信任客户端金额。
//
// Stripe 走「真订阅(recurring)」:每个套餐对应一个 Stripe Price(按月循环),其
// price id 从环境变量读(STRIPE_PRICE_STARTER / _GROWTH / _PRO),便于 test/live 切换。
// amountMinor 仅用于展示与对账,真正扣款以 Stripe Price 为准。

export type PlanId = "starter" | "growth" | "pro" | "video_service_offer";

// 购买区域:决定用哪套 Stripe Price 与续费方式。
//  · intl(国际市场):用 stripePriceId(循环 Price)→ 订阅,自动续费。
//  · cn  (中国大陆):用 stripePriceIdCn(一次性 Price)→ 一次性付款,不自动续费。
export type PurchaseRegion = "intl" | "cn";

export interface PlanQuotas {
  /** 每个计费周期可生成的广告视频数(按 15s 折算个数) */
  videos: number;
  /** 每个计费周期可生成的广告图片数(成图张数) */
  images: number;
}

export interface PlanFeatures {
  productUnderstanding: boolean; // AI Product Understanding
  creativeGeneration: boolean; // AI Creative Generation
  languages: number; // 支持语言数(8 Languages)
  export1080p: boolean; // 1080P 导出(仅 Pro)
}

export interface Plan {
  id: PlanId;
  name: string;
  /** 展示价格(最小货币单位,如美分);真实扣款以 Stripe Price 为准 */
  amountMinor: number;
  currency: string;
  interval: "month";
  quotas: PlanQuotas;
  features: PlanFeatures;
  /** 推荐角标 */
  recommended?: boolean;
  /** 该套餐对应的 Stripe 循环 Price id(env 注入);缺失则订阅结账不可用 */
  stripePriceId?: string;
  /** 中国大陆专用的 Stripe 一次性 Price id(env 注入)。中国大陆套餐不自动续费,
   *  按「一次性付款 + 发放一个周期配额」处理;缺失则中国大陆区结账不可用。 */
  stripePriceIdCn?: string;
  /** 仅对 BYOM(自带模型)账号开放:不展示给普通账号,普通账号结账被拒。 */
  byomOnly?: boolean;
}

const BASE_FEATURES = {
  productUnderstanding: true,
  creativeGeneration: true,
  languages: 8,
} as const;

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    amountMinor: 1999, // $19.99
    currency: "usd",
    interval: "month",
    quotas: { videos: 5, images: 50 },
    features: { ...BASE_FEATURES, export1080p: false },
    stripePriceId: process.env.STRIPE_PRICE_STARTER,
    stripePriceIdCn: process.env.STRIPE_PRICE_STARTER_CN,
  },
  {
    id: "growth",
    name: "Growth",
    amountMinor: 4999, // $49.99
    currency: "usd",
    interval: "month",
    quotas: { videos: 15, images: 200 },
    features: { ...BASE_FEATURES, export1080p: false },
    recommended: true,
    stripePriceId: process.env.STRIPE_PRICE_GROWTH,
    stripePriceIdCn: process.env.STRIPE_PRICE_GROWTH_CN,
  },
  {
    id: "pro",
    name: "Pro",
    amountMinor: 9999, // $99.99
    currency: "usd",
    interval: "month",
    quotas: { videos: 35, images: 500 },
    features: { ...BASE_FEATURES, export1080p: true },
    stripePriceId: process.env.STRIPE_PRICE_PRO,
    stripePriceIdCn: process.env.STRIPE_PRICE_PRO_CN,
  },
  {
    // BYOM 专属套餐:自带 Seedance 模型的账号,按每端(15s)视频 $1.5 服务费计,
    // $1500/月 = 1000 个视频额度。仅对被打标签的账号开放。
    id: "video_service_offer",
    name: "Video Service Offer",
    amountMinor: 150000, // $1500.00
    currency: "usd",
    interval: "month",
    quotas: { videos: 1000, images: 1000 },
    features: { ...BASE_FEATURES, export1080p: false },
    stripePriceId: process.env.STRIPE_PRICE_VIDEO_SERVICE_OFFER,
    byomOnly: true,
  },
];

export function getPlan(id: string | undefined | null): Plan | undefined {
  if (!id) return undefined;
  return PLANS.find((p) => p.id === id);
}

/** 通过 Stripe Price id 反查套餐(webhook 里据订阅项判断用户选了哪个套餐)。
 *  同时匹配国际循环 Price 与中国大陆一次性 Price。 */
export function getPlanByPriceId(priceId: string | undefined | null): Plan | undefined {
  if (!priceId) return undefined;
  return PLANS.find(
    (p) =>
      (p.stripePriceId && p.stripePriceId === priceId) ||
      (p.stripePriceIdCn && p.stripePriceIdCn === priceId)
  );
}

/** 按购买区域取该套餐应使用的 Stripe Price id(cn → 一次性;intl → 循环)。 */
export function priceIdForRegion(plan: Plan, region: PurchaseRegion): string | undefined {
  return region === "cn" ? plan.stripePriceIdCn : plan.stripePriceId;
}

/** 区域合法性收窄:仅接受 "cn" / "intl",其它一律按 "intl" 兜底。 */
export function normalizeRegion(v: unknown): PurchaseRegion {
  return v === "cn" ? "cn" : "intl";
}

/** 套餐功能位转成展示用的清单(给前端套餐卡渲染)。 */
export function planFeatureLines(plan: Plan): string[] {
  const lines: string[] = [`${plan.quotas.videos} 个 15秒广告视频`];
  if (plan.quotas.images > 0) lines.push(`${plan.quotas.images} 张广告图片`);
  if (plan.byomOnly) lines.push("自带 Seedance 模型(BYOM)");
  if (plan.features.export1080p) lines.push("1080P Export");
  if (plan.features.productUnderstanding) lines.push("AI Product Understanding");
  if (plan.features.creativeGeneration) lines.push("AI Creative Generation");
  lines.push(`${plan.features.languages} Languages`);
  return lines;
}
