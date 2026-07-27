import { completeJson, type LlmMeta } from "../../../llm/openai.js";
import { ImageProductInput, ImageProductOutput } from "./schema.js";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt.js";

export const PROMPT_VERSION = "img-pu-v1";

/**
 * Product Understanding (image) — 把产品描述/图片 → 类目 + 卖点 + 视觉属性。
 * 与视频版 product-understanding 区别:归入 6 个图片类目,并抽取受控视觉属性,
 * 供 Creative Strategy 选角与 Prompt Orchestration 写图像 prompt。
 */
export async function runImageProductUnderstanding(
  rawInput: unknown
): Promise<{ output: ImageProductOutput; meta: LlmMeta & { promptVersion: string } }> {
  const input = ImageProductInput.parse(rawInput ?? {});

  const { data, meta } = await completeJson({
    schema: ImageProductOutput,
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(input),
    images: input.productImageUrl ? [input.productImageUrl] : undefined,
    temperature: 0.3,
  });

  return { output: data, meta: { ...meta, promptVersion: PROMPT_VERSION } };
}
