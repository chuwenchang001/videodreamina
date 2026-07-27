import { completeJson, type LlmMeta } from "../../../llm/openai.js";
import { CreativeStrategyInput, CreativeStrategyOutput } from "./schema.js";
import { SYSTEM_PROMPT, buildUserPrompt, resolveObjective } from "./prompt.js";

// 改 prompt / 打分规则 / KB 注入逻辑都 +1,便于回溯与 A/B。
export const PROMPT_VERSION = "cse-v1";

/**
 * Creative Strategy Engine — 把商品/受众/平台/目标 → 可执行的图片创意策略简报。
 * 消费 KB:taxonomy + strategy-rules + creative-frameworks + ad-compliance。
 * 产出 CreativeStrategyOutput,直接喂给 Prompt Orchestration。
 */
export async function runCreativeStrategy(
  rawInput: unknown
): Promise<{ output: CreativeStrategyOutput; meta: LlmMeta & { promptVersion: string } }> {
  const input = CreativeStrategyInput.parse(rawInput ?? {});

  const { data, meta } = await completeJson({
    schema: CreativeStrategyOutput,
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(input),
    // 有产品图则随路传入,便于模型让策略贴合真实产品
    images: input.productImageUrl ? [input.productImageUrl] : undefined,
    temperature: 0.4, // 决策类:低温保证一致与可复现
  });

  // 兜底:模型若漏回显 objective,用规则解析结果补齐
  if (!data.objective) data.objective = resolveObjective(input);

  return { output: data, meta: { ...meta, promptVersion: PROMPT_VERSION } };
}
