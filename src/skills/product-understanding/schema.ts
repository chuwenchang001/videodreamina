import { z } from "zod";
import { PLATFORM_IDS, VIDEO_TYPE_IDS, CATEGORY_IDS } from "./taxonomy.js";

// ── Input Schema(必须):规范并校验 runInput ───────────────────────────────
// platform / videoType 由用户传入(带默认值,兼容历史未传的旧 run);
// category 不在输入里 —— 由 Skill 内部 AI 自动归类。
// .passthrough() 容忍额外字段(如旧调用方的 audience),不丢信息也不报错。
export const ProductUnderstandingInput = z
  .object({
    product: z.string().min(1, "product 不能为空"),
    features: z.array(z.string()).default([]),
    price: z.string().optional(),
    scenario: z.string().optional(),
    brandTone: z.string().optional().describe("品牌调性/语气(可选)"),
    productImageUrl: z
      .string()
      .optional()
      .describe("产品图片公网 URL(本地文件经 TOS 上传后得到),用于多模态理解与下游视频产品一致性"),
    productImageUrls: z
      .array(z.string())
      .optional()
      .describe("多张产品图公网 URL(支持多图上传),全部用于多模态理解"),
    platform: z
      .enum(PLATFORM_IDS)
      .default("douyin")
      .describe("投放平台 id,见 taxonomy.PLATFORMS"),
    videoType: z
      .enum(VIDEO_TYPE_IDS)
      .default("spoken_grass")
      .describe("视频类型 id,见 taxonomy.VIDEO_TYPES"),
  })
  .passthrough();

export type ProductUnderstandingInput = z.infer<typeof ProductUnderstandingInput>;

// ── 容错:模型偶尔把"字符串数组"返回成一整段字符串(换行/逗号/顿号/分号分隔),
//    导致 zod 校验直接 "Expected array, received string" 而整个 run FAILED。
//    这里在校验前做一次归一化:字符串→按常见分隔符切成数组;已是数组则清洗空项。
//    min/max 等内容约束保持不变,真正"产出不足"仍会如实报错。
const splitToList = (s: string): string[] =>
  s
    .split(/\r?\n|[,，;；、]/)
    .map((x) => x.trim())
    .filter(Boolean);

// 返回类型保持为内层数组类型(编译期视作 string[]),运行时是带预处理的校验。
const looseStringArray = <T extends z.ZodArray<z.ZodString>>(inner: T): T =>
  z.preprocess((v) => {
    if (typeof v === "string") return splitToList(v);
    if (Array.isArray(v))
      return v
        .map((x) => (typeof x === "string" ? x.trim() : x))
        .filter((x) => x != null && x !== "");
    return v;
  }, inner) as unknown as T;

// ── Output Schema(强烈建议):保证结构稳定,供下游与落库消费 ───────────────

// Evaluation Rules 的五维打分(1–5)
export const DirectionScores = z.object({
  platformFit: z.number().min(1).max(5).describe("平台契合度"),
  audienceResonance: z.number().min(1).max(5).describe("人群共鸣"),
  productFit: z.number().min(1).max(5).describe("卖点承载"),
  feasibility: z.number().min(1).max(5).describe("制作可执行性"),
  differentiation: z.number().min(1).max(5).describe("差异化/记忆点"),
});

// 单个创意方向(保留 title/angle/rationale,向后兼容 Skill2 的消费方式)
export const CreativeDirection = z.object({
  title: z.string().describe("创意方向名称"),
  angle: z.string().describe("切入角度/核心洞察"),
  rationale: z.string().describe("为什么适合该商品×平台×视频类型"),
  scores: DirectionScores,
  totalScore: z.number().min(5).max(25).describe("五维之和"),
  recommended: z.boolean().describe("是否为最终决策方向"),
});

export const ProductUnderstandingOutput = z.object({
  // AI 自动归类结果
  classification: z.object({
    categoryId: z.enum(CATEGORY_IDS).describe("归入的内置类目 id"),
    categoryLabel: z.string().describe("类目中文名"),
    confidence: z.number().min(0).max(1).describe("归类置信度"),
    reasoning: z.string().describe("归类依据"),
  }),
  productSummary: z.string().describe("一句话概括商品与核心价值"),
  targetAudience: looseStringArray(z.array(z.string()).min(2).max(4)).describe("目标人群画像"),
  sellingPoints: looseStringArray(z.array(z.string()).min(3).max(6)).describe("核心卖点"),
  painPointsSolved: looseStringArray(z.array(z.string())).describe("解决的痛点"),

  // 平台 / 视频类型策略(把 KB 与决策规则落到具体执行)
  platformStrategy: z.object({
    platform: z.string().describe("回显输入的平台 id"),
    appliedNorms: looseStringArray(z.array(z.string())).describe("应用到的平台内容惯例"),
    hookGuidance: z.string().describe("针对该平台的开场/钩子建议"),
  }),
  videoTypeStrategy: z.object({
    videoType: z.string().describe("回显输入的视频类型 id"),
    formatNotes: looseStringArray(z.array(z.string())).describe("该形态的执行要点"),
  }),

  // 2–4 个候选方向,按 totalScore 从高到低排序(向后兼容:首项即最佳)
  creativeDirections: z.array(CreativeDirection).min(2).max(4),

  // 最终决策:选定方向 + 决策依据
  recommendedDirection: z.object({
    title: z.string(),
    angle: z.string(),
    whyBest: z.string().describe("为何最优,需引用平台/类目/视频类型决策依据"),
    executionHints: looseStringArray(z.array(z.string())).describe("落地执行提示,供下游 Creative 展开"),
    expectedTotalScore: z.number().min(5).max(25),
  }),
});

export type ProductUnderstandingOutput = z.infer<typeof ProductUnderstandingOutput>;
