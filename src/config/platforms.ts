// ── 投放平台目录(前端单一可信源)────────────────────────────────────────────
// 11 个平台的 id/label/logo 与「哪些 market 会投放它」的标签。
// 三个页面(/、/images、/videos)从这里按当前 market 过滤出可见平台,
// 不再各自内联一份(避免再次漂移)。
// 注:后端两条管线的 taxonomy 仍保留全集 —— 过滤是前端展示层的事。

import type { PlatformMarket } from "./markets.js";

/** 下拉框里的平台分组:国际市场 / 中国市场。 */
export type PlatformGroupId = "international" | "china";

export interface PlatformDef {
  id: string;
  label: string;
  /** public/brands/<logo>.svg;无则下拉纯文字 */
  logo?: string;
  /** 哪些 market 会投放此平台 */
  markets: PlatformMarket[];
  /** 下拉框分组归属 */
  group: PlatformGroupId;
}

export const PLATFORM_CATALOG: PlatformDef[] = [
  // 海外/全球平台:出海卖家 + 东南亚本地商家
  { id: "tiktok", label: "TikTok", logo: "tiktok", markets: ["cn_global", "sea_local"], group: "international" },
  { id: "instagram", label: "Instagram", logo: "instagram", markets: ["cn_global", "sea_local"], group: "international" },
  { id: "facebook", label: "Facebook", logo: "facebook", markets: ["cn_global", "sea_local"], group: "international" },
  { id: "shopee", label: "Shopee", logo: "shopee", markets: ["cn_global", "sea_local"], group: "international" },
  { id: "lazada", label: "Lazada", logo: "lazada", markets: ["cn_global", "sea_local"], group: "international" },
  { id: "youtube", label: "YouTube", logo: "youtube", markets: ["cn_global", "sea_local"], group: "international" },
  // Amazon:主要面向出海(全球开店)
  { id: "amazon", label: "Amazon", logo: "amazon", markets: ["cn_global"], group: "international" },
  // 国内平台:仅国内卖家
  { id: "douyin", label: "Douyin", logo: "douyin", markets: ["cn_domestic"], group: "china" },
  { id: "kuaishou", label: "Kuaishou", logo: "kuaishou", markets: ["cn_domestic"], group: "china" },
  { id: "shipinhao", label: "WeChat Channels", logo: "shipinhao", markets: ["cn_domestic"], group: "china" },
  { id: "xiaohongshu", label: "Xiaohongshu (RED)", logo: "xiaohongshu", markets: ["cn_domestic"], group: "china" },
];

export interface PlatformGroup {
  id: PlatformGroupId;
  label: string;
  platforms: PlatformDef[];
}

/** 下拉框分组(展示顺序):按 owner 要求中国市场在前、国际市场在后。 */
export const PLATFORM_GROUPS: PlatformGroup[] = [
  { id: "china", label: "China Market", platforms: PLATFORM_CATALOG.filter((p) => p.group === "china") },
  { id: "international", label: "International Market", platforms: PLATFORM_CATALOG.filter((p) => p.group === "international") },
];

/** 取某 market 下可见的平台;market 为空时返回全集(兜底,保持旧行为)。 */
export function platformsForMarket(market?: string | null): PlatformDef[] {
  if (!market) return PLATFORM_CATALOG;
  return PLATFORM_CATALOG.filter((p) => p.markets.includes(market as PlatformMarket));
}

export const getPlatformDef = (id: string) =>
  PLATFORM_CATALOG.find((p) => p.id === id);
