import "dotenv/config";
import OpenAI from "openai";
import type { z } from "zod";

// baseURL 可选:配了就走 OpenAI 兼容的第三方端点(如 BytePlus ModelArk),
// 不配则走 OpenAI 官方。例:https://ark.ap-southeast.bytepluses.com/api/v3
export const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || undefined;

// 懒加载单例 client。
// 注意:OpenAI SDK 在 new 时若无 key 会直接抛错,所以不能在模块顶层 eager 构造,
// 否则会绕过下面的 assertOpenAIKey 守卫、且模块一被 import 就崩。
let _client: OpenAI | null = null;
export function getOpenAI(): OpenAI {
  assertOpenAIKey();
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      baseURL: OPENAI_BASE_URL,
    });
  }
  return _client;
}

// 模型可通过环境变量切换;默认值请按你实际有权限的模型调整。
export const OPENAI_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o";

// 成本估算统一走 config/pricing.ts 的 List Price 表(单一可信源);
// 未知模型则不估算成本(返回 undefined,不阻断流程)。
import { costTextUsd } from "../config/pricing.js";

export function estimateCostUsd(
  model: string,
  inputTokens?: number,
  outputTokens?: number,
  cachedInputTokens?: number
): number | undefined {
  return costTextUsd(model, inputTokens, outputTokens, cachedInputTokens);
}

// 在调用前显式校验,给出清晰报错而非 SDK 的隐晦异常。
export function assertOpenAIKey(): void {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error(
      "缺少 OPENAI_API_KEY。请在项目根目录 .env 中加入:OPENAI_API_KEY=sk-..."
    );
  }
}

// LLM 调用返回的可观测元信息
export interface LlmMeta {
  model: string;
  tokensInput?: number;
  tokensOutput?: number;
  costUsd?: number;
}

/**
 * 共享助手:让模型返回 JSON,用 zod 校验后返回类型安全的结果 + 成本/token。
 * Skill1~3 都走这里,保证调用形态、错误处理、成本统计一致。
 *
 * 用 JSON 模式(而非严格 json_schema)以兼容 ModelArk 等 OpenAI 兼容端点;
 * 真正的结构保证由 zod 在客户端做。
 */
export async function completeJson<T>(args: {
  schema: z.ZodType<T>;
  system: string;
  user: string;
  images?: string[]; // 可选:多模态,把图片 URL 随 user 消息一起传给视觉模型
  temperature?: number;
}): Promise<{ data: T; meta: LlmMeta }> {
  const openai = getOpenAI();

  // 有图片则用 content 数组(文本 + 图片);否则保持纯文本字符串。
  const userContent =
    args.images && args.images.length
      ? [
          { type: "text", text: args.user },
          ...args.images.map((url) => ({ type: "image_url", image_url: { url } })),
        ]
      : args.user;

  const completion = await openai.chat.completions.create({
    model: OPENAI_MODEL,
    temperature: args.temperature ?? 0.7,
    messages: [
      { role: "system", content: args.system },
      { role: "user", content: userContent as any },
    ],
    response_format: { type: "json_object" },
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) throw new Error("模型未返回内容");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`模型返回非合法 JSON: ${raw.slice(0, 300)}`);
  }

  const data = args.schema.parse(json); // 不符合 schema 直接抛错(落库可见)
  const usage = completion.usage;
  return {
    data,
    meta: {
      model: OPENAI_MODEL,
      tokensInput: usage?.prompt_tokens,
      tokensOutput: usage?.completion_tokens,
      costUsd: estimateCostUsd(
        OPENAI_MODEL,
        usage?.prompt_tokens,
        usage?.completion_tokens,
        usage?.prompt_tokens_details?.cached_tokens
      ),
    },
  };
}
