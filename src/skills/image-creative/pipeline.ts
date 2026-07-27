import { z } from "zod";
import { PLATFORM_IDS, REGION_IDS, OBJECTIVE_IDS } from "./ids.js";
import { runImageProductUnderstanding } from "./product-understanding/index.js";
import { runAudienceUnderstanding } from "./audience-understanding/index.js";
import { runCreativeStrategy } from "./creative-strategy/index.js";
import { runPromptOrchestration } from "./prompt-orchestration/index.js";
import { runImageGeneration } from "./image-generation/index.js";

// 端到端入口输入(基本对应首页表单)
export const ImageCreativePipelineInput = z
  .object({
    product: z.string().min(1),
    features: z.array(z.string()).default([]),
    brandTone: z.string().optional(),
    platform: z.enum(PLATFORM_IDS),
    region: z.enum(REGION_IDS).optional(),
    objective: z.enum(OBJECTIVE_IDS).optional(),
    assetCount: z.number().int().min(1).max(10).default(3),
    language: z.string().default("en"),
    productImageUrl: z.string().optional(),
    // 用户多选的图片类型(Image Type);策略阶段只从该集合里给每张图选型。空/未传则由 AI 自由规划。
    imageTypes: z.array(z.string()).optional(),
    // 促销信息(仅当选了 promotion 类型时有意义):原价 + 折扣比例(% off)。
    promotion: z
      .object({
        originalPrice: z.string().optional(),
        discountPercent: z.number().optional(),
      })
      .optional(),
    persistToTos: z.boolean().default(true),
    generate: z
      .boolean()
      .default(true)
      .describe("false 时只产出 prompts、不真正调用图片模型(省成本/调试)"),
  })
  .passthrough();

export type ImageCreativePipelineInput = z.infer<typeof ImageCreativePipelineInput>;

export type PipelineStage =
  | "product_understanding"
  | "audience"
  | "strategy"
  | "prompts"
  | "images"
  | "done";

// 对应 Prisma ImageSkillName
export type PipelineSkill =
  | "PRODUCT_UNDERSTANDING"
  | "AUDIENCE_UNDERSTANDING"
  | "CREATIVE_STRATEGY"
  | "PROMPT_ORCHESTRATION"
  | "IMAGE_GENERATION";

export type StepPayload = { input?: unknown; output: unknown; meta?: unknown };

// 钩子:onStage 进入阶段前回调(进度);onStep 某 skill 完成后回调(落库)
export type PipelineHooks = {
  onStage?: (stage: PipelineStage) => void | Promise<void>;
  onStep?: (skill: PipelineSkill, payload: StepPayload) => void | Promise<void>;
};

/**
 * Image Creative 端到端 pipeline:
 *   Product Understanding → Audience Understanding → Creative Strategy
 *   → Prompt Orchestration → Image Generation
 * 各阶段产出全部回传,便于落库/调试/前端展示。
 */
export async function runImageCreativePipeline(rawInput: unknown, hooks?: PipelineHooks) {
  const input = ImageCreativePipelineInput.parse(rawInput ?? {});

  // 1) 商品理解(类目 + 卖点 + 视觉属性)
  await hooks?.onStage?.("product_understanding");
  const puInput = {
    product: input.product,
    features: input.features,
    brandTone: input.brandTone,
    productImageUrl: input.productImageUrl,
  };
  const pu = await runImageProductUnderstanding(puInput);
  await hooks?.onStep?.("PRODUCT_UNDERSTANDING", { input: puInput, output: pu.output, meta: pu.meta });

  // 2) 受众理解
  await hooks?.onStage?.("audience");
  const auInput = {
    productSummary: pu.output.productSummary,
    categoryId: pu.output.categoryId,
    sellingPoints: pu.output.sellingPoints,
    platform: input.platform,
    region: input.region,
  };
  const au = await runAudienceUnderstanding(auInput);
  await hooks?.onStep?.("AUDIENCE_UNDERSTANDING", { input: auInput, output: au.output, meta: au.meta });

  // 3) 创意策略(选角 + assetPlan)
  await hooks?.onStage?.("strategy");
  const cseInput = {
    productSummary: pu.output.productSummary,
    categoryId: pu.output.categoryId,
    sellingPoints: pu.output.sellingPoints,
    painPointsSolved: pu.output.painPointsSolved,
    audienceId: au.output.audienceId,
    region: au.output.region ?? input.region,
    platform: input.platform,
    objective: input.objective,
    brandTone: input.brandTone,
    assetCount: input.assetCount,
    productImageUrl: input.productImageUrl,
    preferredImageTypes: input.imageTypes,
    promotion: input.promotion,
  };
  const cse = await runCreativeStrategy(cseInput);
  await hooks?.onStep?.("CREATIVE_STRATEGY", { input: cseInput, output: cse.output, meta: cse.meta });

  // 4) Prompt 编排(确定性)
  await hooks?.onStage?.("prompts");
  const poInput = {
    productSummary: pu.output.productSummary,
    categoryId: pu.output.categoryId,
    visualAttributes: pu.output.visualAttributes,
    assetPlan: cse.output.assetPlan,
    language: input.language,
    region: au.output.region ?? input.region,
    brandTone: input.brandTone,
    productImageUrl: input.productImageUrl,
    promotion: input.promotion,
  };
  const po = await runPromptOrchestration(poInput);
  await hooks?.onStep?.("PROMPT_ORCHESTRATION", { output: po.output, meta: po.meta });

  // 5) 图片生成(可跳过)
  await hooks?.onStage?.("images");
  const gen = input.generate
    ? await runImageGeneration({ prompts: po.output.prompts, persistToTos: input.persistToTos })
    : null;
  if (gen) await hooks?.onStep?.("IMAGE_GENERATION", { output: gen.output, meta: gen.meta });

  const result = {
    productUnderstanding: pu.output,
    audience: au.output,
    strategy: cse.output,
    prompts: po.output,
    images: gen?.output ?? null,
    meta: {
      productUnderstanding: pu.meta,
      audience: au.meta,
      strategy: cse.meta,
      promptOrchestration: po.meta,
      imageGeneration: gen?.meta ?? null,
    },
  };
  await hooks?.onStage?.("done");
  return result;
}
