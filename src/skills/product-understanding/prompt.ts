import {
  CATEGORIES,
  getPlatform,
  getVideoType,
  type PlatformKB,
  type VideoTypeKB,
} from "./taxonomy.js";
import { DECISION_RULES } from "./decision-rules.js";
import { EVALUATION_RULES } from "./evaluation.js";
import { FEW_SHOT_SAMPLES } from "./few-shot.js";
import type { ProductUnderstandingInput } from "./schema.js";

// ── System Prompt(必须):角色 + 规则 + 量表(相对稳定,适合缓存/复用) ──────
export const SYSTEM_PROMPT = `你是一名资深的广告创意策略师 + 投放策略专家。
在为商品制作广告视频前,你要:先把商品自动归入给定类目体系,再结合【投放平台】与
【视频类型】的特性,决策出最合适的广告创意方向,并用统一量表打分、选出唯一最优方向。
输出要具体、有洞察、可执行,避免空泛套话。

语言要求:所有面向用户展示的可读字段一律用英文(English)输出 —— 包括 productSummary、
sellingPoints、targetAudience、creativeDirections 与 recommendedDirection 的
title/angle/whyBest/executionHints、platformStrategy、videoTypeStrategy 等文本。
(枚举型 id 如 categoryId/platform/videoType 保持原样;真正的视频台词/配音语言由下游环节按用户所选语种处理,与此处展示语言无关。)

${DECISION_RULES}

${EVALUATION_RULES}

输出纪律:只返回一个 JSON 对象,不要任何额外说明文字或 markdown 代码块围栏。`;

// 把选中的平台 KB 序列化为可读文本(只注入相关项以省 token)
function renderPlatform(p: PlatformKB): string {
  return `平台【${p.label}(${p.id})】
- 时长:${p.durationHint}
- 主力人群:${p.audience}
- 算法偏好:${p.algoPreference}
- 内容惯例:${p.contentNorms.join(";")}
- 限制/坑:${p.constraints.join(";")}`;
}

function renderVideoType(v: VideoTypeKB): string {
  return `视频类型【${v.label}(${v.id})】
- 擅长:${v.strengths.join(";")}
- 适合:${v.bestFor}
- 注意:${v.watchouts.join(";")}`;
}

// 全量类目清单(AI 自动归类的候选集)
function renderCategories(): string {
  return CATEGORIES.map(
    (c) =>
      `- ${c.id}(${c.label}):创意倾向=${c.decisionHints.join("/")};红线=${c.riskNotes.join("/")}`
  ).join("\n");
}

// 抽取范例的精简形态(避免 prompt 过长,仅保留思路所需字段)
function renderFewShot(): string {
  return FEW_SHOT_SAMPLES.map((s, i) => {
    return `【范例${i + 1}:${s.title}】
输入:${JSON.stringify(s.input)}
输出:${JSON.stringify(s.output)}`;
  }).join("\n\n");
}

// ── User Prompt(必须):动态注入相关 KB + 范例 + 本次商品输入 ────────────────
export function buildUserPrompt(input: ProductUnderstandingInput): string {
  const platform = getPlatform(input.platform);
  const videoType = getVideoType(input.videoType);

  const imageNote = input.productImageUrl
    ? `\n== 产品图片 ==\n已随附产品图片(见图)。请结合图片中产品的真实外观/形态/材质来刻画卖点与创意方向,确保后续视频能忠实还原该产品。\n`
    : "";

  return `请为以下商品产出「自动归类 + 商品理解 + 平台/视频类型策略 + 创意方向决策」。
${imageNote}

== 内置类目体系(必须把商品归入其一)==
${renderCategories()}

== 本次投放平台知识 ==
${platform ? renderPlatform(platform) : `(未知平台 ${input.platform})`}

== 本次视频类型知识(用户已指定,不可更换形态)==
${videoType ? renderVideoType(videoType) : `(未知视频类型 ${input.videoType})`}

== 参考范例(学习其归类/打分/决策的思路,不要照抄内容)==
${renderFewShot()}

== 本次商品信息 ==
${JSON.stringify(
  {
    product: input.product,
    features: input.features,
    price: input.price,
    scenario: input.scenario,
    brandTone: input.brandTone,
    platform: input.platform,
    videoType: input.videoType,
  },
  null,
  2
)}

要求:
1. 先把商品自动归入上面的内置类目(给 categoryId/label/置信度/依据)。
2. 概括商品、刻画 2–4 类目标人群、提炼 3–6 个核心卖点与所解决痛点。
3. 给出平台策略(应用的内容惯例 + 开场钩子)与视频类型执行要点。
4. 产出 2–4 个候选创意方向,每个按五维量表打分并算 totalScore,按分从高到低排序。
5. 选出唯一最优方向写入 recommendedDirection,whyBest 必须引用决策规则与量表依据。
6. platformStrategy.platform 回显 "${input.platform}",videoTypeStrategy.videoType 回显 "${input.videoType}"。

只返回一个 JSON 对象,字段结构严格匹配约定的 Output Schema。`;
}
