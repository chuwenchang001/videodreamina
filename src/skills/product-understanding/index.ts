import { SkillName } from "@prisma/client";
import type { Skill } from "../types.js";
import { completeJson } from "../../llm/openai.js";
import { ProductUnderstandingInput, ProductUnderstandingOutput } from "./schema.js";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt.js";

// prompt 版本号:改 prompt / 决策规则 / 量表 / few-shot / 类目知识 都要 +1,便于回溯与 A/B。
const PROMPT_VERSION = "pu-v5";

// Skill1 — 商品理解 + 创意方向决策。
// 升级点(v2):结合【商品类目(AI自动归类)× 投放平台 × 视频类型】决策最合适的创意方向。
// 组件:System Prompt / Input Schema / Output Schema / Few-shot / Decision Rules /
//       Taxonomy KB / Evaluation Rules(核心 7 项,均内联实现,无外部 RAG)。
export const productUnderstanding: Skill = {
  name: SkillName.PRODUCT_UNDERSTANDING,
  async run(ctx) {
    // Input Schema:在 Skill 入口校验/规范 runInput(并为历史 run 补默认 platform/videoType)
    const input = ProductUnderstandingInput.parse(ctx.runInput ?? {});

    const { data, meta } = await completeJson({
      schema: ProductUnderstandingOutput,
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(input),
      // 有产品图则多模态理解,让卖点/人群/方向贴合真实外观(支持多图)
      images:
        input.productImageUrls?.length
          ? input.productImageUrls
          : input.productImageUrl
            ? [input.productImageUrl]
            : undefined,
      temperature: 0.4, // 决策类任务取较低温度,保证一致性与可复现
    });

    return { output: data, meta: { ...meta, promptVersion: PROMPT_VERSION } };
  },
};
