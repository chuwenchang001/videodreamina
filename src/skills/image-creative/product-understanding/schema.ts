import { z } from "zod";
import { CATEGORY_IDS } from "../ids.js";

// ── Input:首页表单产物(产品描述 + 卖点 + 上传图)──────────────────────────
export const ImageProductInput = z
  .object({
    product: z.string().min(1, "product 不能为空").describe("产品描述"),
    features: z.array(z.string()).default([]).describe("卖点(每行一条)"),
    brandTone: z.string().optional().describe("品牌调性/语气(可选)"),
    productImageUrl: z
      .string()
      .optional()
      .describe("产品图公网 URL(TOS),用于多模态理解与下游 image-to-image 保真"),
  })
  .passthrough();

export type ImageProductInput = z.infer<typeof ImageProductInput>;

// ── Output:喂给 Audience Understanding + Creative Strategy + Prompt Orchestration ─
// visualAttributes 的取值来自 kb/visual-attributes.json -> extraction_targets。
export const VisualAttributes = z.object({
  material: z.string().describe("attributes.material 之一"),
  finish: z.string().describe("attributes.finish 之一"),
  formFactor: z.string().describe("attributes.form_factor 之一"),
  shapeSilhouette: z.string().describe("attributes.shape_silhouette 之一"),
  primaryColorFamily: z.string().describe("attributes.color_family 之一"),
  texture: z.string().describe("attributes.texture 之一"),
  transparency: z.string().describe("attributes.transparency 之一"),
  scaleCue: z.string().describe("attributes.scale_cue 之一"),
  heroVisualFeatures: z
    .array(z.string())
    .max(3)
    .describe("0-3 个 attributes.hero_visual_feature"),
});

export const ImageProductOutput = z.object({
  productSummary: z.string().describe("一句话概括商品与核心价值"),
  categoryId: z.enum(CATEGORY_IDS).describe("归入的图片类目 id,见 taxonomy.product_categories"),
  categoryConfidence: z.number().min(0).max(1).describe("归类置信度"),
  categoryReasoning: z.string().describe("归类依据"),
  sellingPoints: z.array(z.string()).min(3).max(6).describe("核心卖点"),
  painPointsSolved: z.array(z.string()).describe("解决的痛点"),
  visualAttributes: VisualAttributes,
});

export type ImageProductOutput = z.infer<typeof ImageProductOutput>;
export type VisualAttributes = z.infer<typeof VisualAttributes>;
