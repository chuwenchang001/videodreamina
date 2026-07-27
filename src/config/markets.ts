// ── 市场 / 版本(edition)配置中枢 ────────────────────────────────────────────
// 三类用户沿一条线坍缩成两个 edition;"出海 vs 国内"只是 CN edition 内的两个 market。
// 所有与地区相关的差异(支付渠道 / 默认界面语言 / 可见投放平台 / 币种 / 登录方式)
// 都从这里读,不在业务代码里散落 if(中国)。
//
// 阶段一:单部署,market 由用户进入时选择(cookie 持久化),运行时解析。
// 阶段二:可改为按部署用 APP_REGION/DEFAULT_MARKET 锁定一个 edition。

export type Market = "cn_domestic" | "cn_global" | "sea_local";
export type Edition = "cn" | "intl";
export type PaymentMethod = "alipay" | "wechat" | "stripe";
export type UiLocale = "zh" | "en" | "id" | "th";

// 平台按"哪个 market 会投放它"打标签;一个平台可属于多个 market。
export type PlatformMarket = Market;

export interface MarketConfig {
  market: Market;
  edition: Edition;
  /** 给用户看的市场名(中/英) */
  label: { zh: string; en: string };
  /** 该 market 默认界面语言 */
  defaultLocale: UiLocale;
  /** 该 market 允许切换的界面语言 */
  locales: UiLocale[];
  /** 结算币种(ISO 4217) */
  currency: string;
  /** 启用的支付渠道(顺序即展示顺序) */
  paymentMethods: PaymentMethod[];
  /** 用于过滤可见投放平台的标签集合 */
  platformMarkets: PlatformMarket[];
}

export const MARKETS: Record<Market, MarketConfig> = {
  cn_domestic: {
    market: "cn_domestic",
    edition: "cn",
    label: { zh: "国内卖家", en: "China (domestic)" },
    defaultLocale: "zh",
    locales: ["zh", "en"],
    currency: "CNY",
    paymentMethods: ["alipay", "wechat"],
    platformMarkets: ["cn_domestic"],
  },
  cn_global: {
    market: "cn_global",
    edition: "cn",
    label: { zh: "出海卖家", en: "China (cross-border)" },
    defaultLocale: "zh",
    locales: ["zh", "en"],
    currency: "CNY",
    paymentMethods: ["alipay", "wechat"],
    platformMarkets: ["cn_global"],
  },
  sea_local: {
    market: "sea_local",
    edition: "intl",
    label: { zh: "东南亚本地商家", en: "Southeast Asia" },
    defaultLocale: "en",
    locales: ["en", "id", "th"],
    currency: "USD",
    paymentMethods: ["stripe"],
    platformMarkets: ["sea_local"],
  },
};

export const ALL_MARKETS = Object.keys(MARKETS) as Market[];

export const isMarket = (v: unknown): v is Market =>
  typeof v === "string" && v in MARKETS;

// 阶段一默认 market:用户尚未选择时的兜底(env 可覆盖,便于阶段二按部署锁定)。
export const DEFAULT_MARKET: Market =
  (isMarket(process.env.DEFAULT_MARKET) && (process.env.DEFAULT_MARKET as Market)) ||
  "cn_global";

export function getMarketConfig(market?: string | null): MarketConfig {
  return isMarket(market) ? MARKETS[market] : MARKETS[DEFAULT_MARKET];
}

export function editionOf(market?: string | null): Edition {
  return getMarketConfig(market).edition;
}
