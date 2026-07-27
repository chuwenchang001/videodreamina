import { z } from "zod";
import { ResolvedPrompt } from "../prompt-orchestration/schema.js";

// ── Input:Prompt Orchestration 的 prompts ──────────────────────────────────
export const ImageGenerationInput = z
  .object({
    prompts: z.array(ResolvedPrompt).min(1),
    persistToTos: z
      .boolean()
      .default(true)
      .describe("生成后是否转存到 TOS(否则返回模型临时 URL)"),
  })
  .passthrough();

export type ImageGenerationInput = z.infer<typeof ImageGenerationInput>;

// ── Output:每张图的生成结果 ─────────────────────────────────────────────────
export const GeneratedImage = z.object({
  imageType: z.string(),
  angle: z.string(),
  ratio: z.string(),
  modelId: z.string(),
  size: z.string(),
  status: z.enum(["ok", "error"]),
  imageUrl: z.string().optional().describe("最终可用 URL(TOS 或模型 URL)"),
  sourceUrl: z.string().optional().describe("模型返回的原始 URL"),
  templateId: z.string().optional(),
  error: z.string().optional(),
});

export const ImageGenerationOutput = z.object({
  images: z.array(GeneratedImage),
  okCount: z.number(),
  errorCount: z.number(),
});

export type GeneratedImage = z.infer<typeof GeneratedImage>;
export type ImageGenerationOutput = z.infer<typeof ImageGenerationOutput>;
