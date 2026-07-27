import { z } from "zod";
import { CATEGORY_IDS, REGION_IDS, IMAGE_TYPE_IDS, ANGLE_IDS } from "../ids.js";
import { VisualAttributes } from "../product-understanding/schema.js";
import { PlannedAsset } from "../creative-strategy/schema.js";

// ── Input:Product Understanding + Creative Strategy 的 assetPlan ─────────────
export const PromptOrchestrationInput = z
  .object({
    productSummary: z.string().min(1),
    categoryId: z.enum(CATEGORY_IDS),
    visualAttributes: VisualAttributes.partial().optional(),
    assetPlan: z.array(PlannedAsset).min(1),
    language: z.string().default("en").describe("CTA 文案语种,见 typography-cta.cta_copy_bank"),
    region: z.enum(REGION_IDS).optional(),
    brandTone: z.string().optional(),
    productImageUrl: z.string().optional().describe("有则走 image-to-image,并作为参考图"),
    // 促销信息:原价 + 折扣比例(% off);promotion 类型图片会据此在画面上渲染促销标。
    promotion: z
      .object({
        originalPrice: z.string().optional(),
        discountPercent: z.number().optional(),
      })
      .optional(),
  })
  .passthrough();

export type PromptOrchestrationInput = z.infer<typeof PromptOrchestrationInput>;

// ── Output:每张图一条可直接送 Image Generation 的解析后 prompt ───────────────
export const ResolvedPrompt = z.object({
  imageType: z.enum(IMAGE_TYPE_IDS),
  angle: z.enum(ANGLE_IDS),
  ratio: z.string(),
  modelId: z.string().describe("model-registry.json 里的模型 id"),
  modelType: z.enum(["text_to_image", "image_to_image"]),
  size: z.string().describe("WxH,来自 model size_map[ratio]"),
  positivePrompt: z.string(),
  negativePrompt: z.string(),
  referenceImageUrl: z.string().optional().describe("image_to_image 的参考图(产品图)"),
  templateId: z.string().optional(),
  seed: z.number().describe("-1 = 随机"),
});

export const PromptOrchestrationOutput = z.object({
  prompts: z.array(ResolvedPrompt).min(1),
});

export type ResolvedPrompt = z.infer<typeof ResolvedPrompt>;
export type PromptOrchestrationOutput = z.infer<typeof PromptOrchestrationOutput>;
