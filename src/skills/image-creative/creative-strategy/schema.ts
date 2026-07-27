import { z } from "zod";
import {
  PLATFORM_IDS,
  CATEGORY_IDS,
  ANGLE_IDS,
  IMAGE_TYPE_IDS,
  AUDIENCE_IDS,
  REGION_IDS,
  OBJECTIVE_IDS,
} from "../ids.js";

// 转出,保持现有引用方式可用
export {
  PLATFORM_IDS,
  CATEGORY_IDS,
  ANGLE_IDS,
  IMAGE_TYPE_IDS,
  AUDIENCE_IDS,
  REGION_IDS,
  OBJECTIVE_IDS,
};

// ── Input Schema:Creative Strategy Engine 接收的上游产物 ────────────────────
// 主要来自 Product Understanding(商品理解)+ Audience Understanding(受众理解)。
// .passthrough() 容忍额外字段,避免上游多传字段时丢信息或报错。
export const CreativeStrategyInput = z
  .object({
    // —— 来自 Product Understanding ——
    productSummary: z.string().min(1, "productSummary 不能为空"),
    categoryId: z
      .enum(CATEGORY_IDS)
      .describe("商品类目 id,见 taxonomy.product_categories"),
    sellingPoints: z.array(z.string()).default([]).describe("核心卖点"),
    painPointsSolved: z.array(z.string()).default([]).describe("解决的痛点"),

    // —— 来自 Audience Understanding(可选)——
    audienceId: z
      .enum(AUDIENCE_IDS)
      .optional()
      .describe("目标人群 id,见 taxonomy.audience_psychology"),
    region: z
      .enum(REGION_IDS)
      .optional()
      .describe("投放地域 id,见 taxonomy.regional_preferences"),

    // —— 投放设定 ——
    platform: z
      .enum(PLATFORM_IDS)
      .describe("投放平台 id,见 taxonomy.platforms"),
    objective: z
      .enum(OBJECTIVE_IDS)
      .optional()
      .describe("营销目标;不传则回退到 strategy-rules.PLATFORM_DEFAULT_OBJECTIVE"),
    brandTone: z.string().optional().describe("品牌调性/语气(可选)"),
    assetCount: z
      .number()
      .int()
      .min(1)
      .max(10)
      .default(3)
      .describe("本次计划产出的图片数量"),
    productImageUrl: z
      .string()
      .optional()
      .describe("产品图公网 URL;有图则下游走 image-to-image 保真"),
    // 用户在表单多选的图片类型;若提供,assetPlan 的每个 imageType 必须只从该集合中选。
    preferredImageTypes: z
      .array(z.enum(IMAGE_TYPE_IDS))
      .optional()
      .describe("用户限定的图片类型集合(多选)"),
    // 促销信息:原价 + 折扣比例(% off),用于 promotion 类型图片。
    promotion: z
      .object({
        originalPrice: z.string().optional(),
        discountPercent: z.number().optional(),
      })
      .optional(),
  })
  .passthrough();

export type CreativeStrategyInput = z.infer<typeof CreativeStrategyInput>;

// ── Output Schema:可被 Prompt Orchestration 直接消费的「创意策略简报」───────

// 单个角度的打分(打分模型见 kb/strategy-rules.ts:base + ruleBoost)
export const AngleScore = z.object({
  angle: z.enum(ANGLE_IDS).describe("角度 id,见 taxonomy.creative_angles"),
  categoryFit: z.number().min(0).max(1).describe("与类目契合"),
  platformFit: z.number().min(0).max(1).describe("与平台契合"),
  audienceFit: z.number().min(0).max(1).describe("与人群契合"),
  objectiveFit: z.number().min(0).max(1).describe("与营销目标契合"),
  ruleBoost: z
    .number()
    .describe("Σ 命中的 SELECTION_RULES boost − suppress 惩罚"),
  finalScore: z.number().describe("加权 base + ruleBoost,用于排序"),
  rationale: z.string().describe("为何给该分数(英文,贴合下游图片 prompt 语域)"),
});

// 计划产出的单张图片(资产)
export const PlannedAsset = z.object({
  imageType: z
    .enum(IMAGE_TYPE_IDS)
    .describe("图片类型 id,见 taxonomy.image_types"),
  angle: z.enum(ANGLE_IDS).describe("采用的创意角度 id"),
  ratio: z
    .string()
    .describe("画幅,如 1:1 / 4:5 / 9:16,应落在该平台 preferred_ratios 内"),
  goal: z.string().describe("该图在漏斗中的目标"),
  keyMessage: z.string().describe("这张图要证明的单一卖点/信息"),
  promptTemplateId: z
    .string()
    .optional()
    .describe("建议复用的模板 id,见 kb/prompt-templates.json"),
  finalScore: z.number().describe("该资产所选角度的 finalScore"),
  rationale: z.string().describe("为何这样规划(英文)"),
});

export const CreativeStrategyOutput = z.object({
  objective: z.enum(OBJECTIVE_IDS).describe("最终采用的营销目标(回显或回退结果)"),
  framework: z.object({
    id: z.string().describe("采用的创意框架 id,见 kb/creative-frameworks.json,如 AIDA"),
    why: z.string().describe("为何选它(英文)"),
  }),
  audienceInsight: z.object({
    triggersToLeverage: z.array(z.string()).describe("要放大的触发点"),
    objectionsToDefuse: z.array(z.string()).describe("要化解的顾虑"),
    regionalNotes: z.array(z.string()).describe("地域/文化注意事项(无 region 时可空)"),
  }),
  // 候选角度排名(按 finalScore 从高到低),供决策追溯
  rankedAngles: z
    .array(AngleScore)
    .min(3)
    .describe("Top 候选角度,按 finalScore 降序"),
  // 具体要生成的图片集(首项为 hero)
  assetPlan: z
    .array(PlannedAsset)
    .min(1)
    .describe("最终图片生产计划,数量 = 输入 assetCount,首项为主视觉"),
  complianceFlags: z
    .array(z.string())
    .describe("本类目/平台需遵守的合规红线,见 ad-compliance / generation-guardrails"),
});

export type CreativeStrategyOutput = z.infer<typeof CreativeStrategyOutput>;
export type AngleScore = z.infer<typeof AngleScore>;
export type PlannedAsset = z.infer<typeof PlannedAsset>;
