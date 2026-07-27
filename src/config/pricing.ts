// ── 模型 List Price 单一可信源 ───────────────────────────────────────────────
// 各模型计费单价集中在这里;落库的 costUsd(Step / ImageStep)由下面的 helper 算出。
// 价格会变,调价只改这一处即可,管线无需改动。
//
// 计费口径:
//   · 文本/多模态 LLM —— 按 token(每百万 token,分输入/输出/缓存命中)
//   · 视频生成        —— 同时维护两套单价:① 按百万 token ② 按秒(分辨率分档)。
//                        有 token 用量时优先按 token 计(更贴近火山方舟实际计费),
//                        否则按秒 × 对应分辨率单价兜底。
//   · 图片生成        —— 按张
//
// 币种:**全部以 USD 计价与计算**。火山方舟(豆包/Seedance)官方价为 CNY 的,
//        已用 cnyToUsd() 折算成 USD 写入下表,注释里保留原始 CNY 价以便对账。

/** 折算汇率:1 USD ≈ ?CNY。仅用于把官方 CNY 价折算成下表的 USD 值。 */
export const CNY_PER_USD = 7.2;
export const cnyToUsd = (cny: number) => cny / CNY_PER_USD;

// ── 文本 / 多模态 LLM:USD / 每百万 token ────────────────────────────────────
export interface TextPrice {
  in: number; // 输入(prompt)
  out: number; // 输出(completion)
  cachedIn?: number; // 缓存命中输入(可选)
}

export const TEXT_PRICES: Record<string, TextPrice> = {
  // 豆包 Seed 2.0 pro(火山方舟,原价 ¥3.2 / ¥16 / ¥0.64 每百万 token)
  "seed-2-0-pro-260328": { in: cnyToUsd(3.2), out: cnyToUsd(16), cachedIn: cnyToUsd(0.64) },
  // OpenAI(本身就是 USD)
  "gpt-4o": { in: 2.5, out: 10 },
  "gpt-4o-mini": { in: 0.15, out: 0.6 },
  "gpt-4.1": { in: 2, out: 8 },
  "gpt-4.1-mini": { in: 0.4, out: 1.6 },
};

// ── 视频生成:两套单价(均 USD)──────────────────────────────────────────────
// perMillionToken:USD / 每百万 token(火山方舟视频按 token 实际结算)。
// perSecond:USD / 秒,按分辨率分档;拿不到分辨率时用 defaultResolution。
// 1080p 为官方锚点,720p/480p 按像素量近似折算(720p≈×0.53,480p≈×0.26)。
export interface VideoPrice {
  perMillionToken?: number; // 无官方 token 价的模型可不填,仅按秒计
  perSecond: Record<string, number>;
  defaultResolution: string;
}

export const VIDEO_PRICES: Record<string, VideoPrice> = {
  // Seedance 2.0:按 token $7/百万;按秒 1080p ≈ ¥1/秒
  "dreamina-seedance-2-0-260128": {
    perMillionToken: 7,
    defaultResolution: "1080p",
    perSecond: { "480p": cnyToUsd(0.26), "720p": cnyToUsd(0.53), "1080p": cnyToUsd(1.0) },
  },
  // Seedance 1.0 pro fast:5s 1080P ≈ ¥1.03 → ¥0.206/秒(暂无官方 token 价)
  "seedance-1-0-pro-fast-251015": {
    defaultResolution: "1080p",
    perSecond: { "480p": cnyToUsd(0.05), "720p": cnyToUsd(0.106), "1080p": cnyToUsd(0.206) },
  },
  // Seedance 1.0 lite t2v(代码默认档):≈ ¥0.49/秒(暂无官方 token 价)
  "seedance-1-0-lite-t2v-250428": {
    defaultResolution: "1080p",
    perSecond: { "480p": cnyToUsd(0.12), "720p": cnyToUsd(0.25), "1080p": cnyToUsd(0.49) },
  },
};

// ── 图片生成:USD / 每张 ──────────────────────────────────────────────────────
export interface ImagePrice {
  perImage: number;
}

export const IMAGE_PRICES: Record<string, ImagePrice> = {
  // gpt-image-2(经第三方代理):按标准档单张估算,实际以代理结算为准。
  "gpt-image-2": { perImage: 0.04 },
};

// ── 成本计算 helper(均返回 USD;无价目/缺参数则返回 undefined,不阻断流程)──────

/** 文本 LLM 成本(USD)。cachedInputTokens 命中缓存的输入 token(从总输入里扣除)。 */
export function costTextUsd(
  model: string,
  inputTokens?: number,
  outputTokens?: number,
  cachedInputTokens?: number
): number | undefined {
  const p = TEXT_PRICES[model];
  if (!p || inputTokens == null || outputTokens == null) return undefined;
  const cached = cachedInputTokens ?? 0;
  const freshIn = Math.max(0, inputTokens - cached);
  return (
    (freshIn / 1e6) * p.in +
    (cached / 1e6) * (p.cachedIn ?? p.in) +
    (outputTokens / 1e6) * p.out
  );
}

/**
 * 视频生成成本(USD)。有 token 用量且该模型配了 perMillionToken → 按 token 计;
 * 否则按秒 × 对应分辨率单价。两者都拿不到则返回 undefined。
 */
export function costVideoUsd(
  model: string,
  opts: { seconds?: number; tokens?: number; resolution?: string }
): number | undefined {
  const p = VIDEO_PRICES[model];
  if (!p) return undefined;
  // ① 优先按 token(更贴近实际结算)
  if (opts.tokens != null && opts.tokens > 0 && p.perMillionToken != null) {
    return (opts.tokens / 1e6) * p.perMillionToken;
  }
  // ② 兜底按秒 × 分辨率单价
  if (opts.seconds != null && opts.seconds > 0) {
    const res =
      opts.resolution && p.perSecond[opts.resolution] != null
        ? opts.resolution
        : p.defaultResolution;
    const rate = p.perSecond[res];
    if (rate != null) return rate * opts.seconds;
  }
  return undefined;
}

/** 图片生成成本(USD):成图张数 × 单张价。 */
export function costImageUsd(model: string, count?: number): number | undefined {
  const p = IMAGE_PRICES[model];
  if (!p || count == null || count <= 0) return undefined;
  return p.perImage * count;
}
