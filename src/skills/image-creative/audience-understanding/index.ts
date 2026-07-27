import { completeJson, type LlmMeta } from "../../../llm/openai.js";
import { AudienceInput, AudienceOutput } from "./schema.js";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt.js";

export const PROMPT_VERSION = "img-au-v1";

/**
 * Audience Understanding — 选定主目标人群 + 触发点/顾虑/语气。
 * 消费 KB:taxonomy.audience_psychology + regional_preferences + audience-personas + cultural-regional。
 * 产出 AudienceOutput,补全 Creative Strategy 的 audienceId/region/insight。
 */
export async function runAudienceUnderstanding(
  rawInput: unknown
): Promise<{ output: AudienceOutput; meta: LlmMeta & { promptVersion: string } }> {
  const input = AudienceInput.parse(rawInput ?? {});

  const { data, meta } = await completeJson({
    schema: AudienceOutput,
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(input),
    temperature: 0.4,
  });

  return { output: data, meta: { ...meta, promptVersion: PROMPT_VERSION } };
}
