import { randomUUID } from "node:crypto";
import { uploadFromUrl, uploadBuffer } from "../../../storage/tos.js";
import { costImageUsd } from "../../../config/pricing.js";
import {
  ImageGenerationInput,
  ImageGenerationOutput,
  type GeneratedImage,
} from "./schema.js";
import type { ResolvedPrompt } from "../prompt-orchestration/schema.js";

export const PROMPT_VERSION = "img-gen-v2-gptimage";

// GPT-image 仅支持这几个尺寸
const VALID_SIZES = new Set(["1024x1024", "1024x1536", "1536x1024", "auto"]);

// OpenAI GPT-image 配置(独立于 ModelArk LLM)
function imageConfig() {
  const baseUrl = process.env.IMAGE_BASE_URL || "https://api.openai.com/v1";
  const key = process.env.IMAGE_API_KEY;
  const model = process.env.IMAGE_MODEL || "gpt-image-2";
  if (!key) throw new Error("缺少 IMAGE_API_KEY,无法调用图片模型");
  return { baseUrl, key, model };
}

// 把任意 size/ratio 收敛到 GPT-image 支持的尺寸
function coerceSize(p: ResolvedPrompt): string {
  if (VALID_SIZES.has(p.size)) return p.size;
  if (p.ratio === "1:1") return "1024x1024";
  if (p.ratio === "16:9") return "1536x1024";
  return "1024x1536"; // 4:5 / 3:4 / 9:16 等竖图
}

// GPT-image 不支持 negative_prompt,折叠为提示词里的 Avoid 子句
function withAvoid(positive: string, negative: string): string {
  if (!negative) return positive;
  const short = negative.split(",").slice(0, 8).map((s) => s.trim()).join(", ");
  return `${positive}. Avoid: ${short}.`;
}

// data[0]:优先 b64_json(GPT-image 默认),兼容个别返回 url 的情况 → 落 TOS
async function persist(item: any, persistToTos: boolean): Promise<{ imageUrl: string; sourceUrl?: string }> {
  if (item?.b64_json) {
    const buf = Buffer.from(item.b64_json, "base64");
    if (!persistToTos) {
      return { imageUrl: `data:image/png;base64,${item.b64_json.slice(0, 0)}` }; // 占位,实际不建议
    }
    const { url } = await uploadBuffer(buf, `generated-images/${randomUUID()}.png`, "image/png");
    return { imageUrl: url };
  }
  if (item?.url) {
    if (!persistToTos) return { imageUrl: item.url, sourceUrl: item.url };
    const { url } = await uploadFromUrl(item.url, `generated-images/${randomUUID()}.png`, "image/png");
    return { imageUrl: url, sourceUrl: item.url };
  }
  throw new Error("图片模型未返回 b64_json 或 url");
}

// 文生图:POST /images/generations
async function genText2Image(p: ResolvedPrompt): Promise<any> {
  const { baseUrl, key, model } = imageConfig();
  const res = await fetch(`${baseUrl}/images/generations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      prompt: withAvoid(p.positivePrompt, p.negativePrompt),
      size: coerceSize(p),
      n: 1,
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`generations ${res.status}: ${t.slice(0, 240)}`);
  }
  const json: any = await res.json();
  if (!json?.data?.[0]) throw new Error(`generations 无 data: ${JSON.stringify(json).slice(0, 200)}`);
  return json.data[0];
}

// 图生图:下载参考图 → multipart POST /images/edits
async function genImage2Image(p: ResolvedPrompt): Promise<any> {
  const { baseUrl, key, model } = imageConfig();
  const refRes = await fetch(p.referenceImageUrl!);
  if (!refRes.ok) throw new Error(`下载参考图失败 ${refRes.status}`);
  const refBuf = Buffer.from(await refRes.arrayBuffer());

  const form = new FormData();
  form.append("model", model);
  form.append("prompt", withAvoid(p.positivePrompt, p.negativePrompt));
  form.append("size", coerceSize(p));
  form.append("n", "1");
  form.append("image", new Blob([new Uint8Array(refBuf)], { type: "image/png" }), "product.png");

  const res = await fetch(`${baseUrl}/images/edits`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` }, // 不要手动设 Content-Type,让 fetch 带 boundary
    body: form,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`edits ${res.status}: ${t.slice(0, 240)}`);
  }
  const json: any = await res.json();
  if (!json?.data?.[0]) throw new Error(`edits 无 data: ${JSON.stringify(json).slice(0, 200)}`);
  return json.data[0];
}

// 生成单张(含容错):任何失败都收敛成 status:error,不抛出
async function processOne(p: ResolvedPrompt, model: string, persistToTos: boolean): Promise<GeneratedImage> {
  const base: GeneratedImage = {
    imageType: p.imageType,
    angle: p.angle,
    ratio: p.ratio,
    modelId: model,
    size: coerceSize(p),
    status: "ok",
    templateId: p.templateId,
  };
  try {
    const item =
      p.modelType === "image_to_image" && p.referenceImageUrl
        ? await genImage2Image(p)
        : await genText2Image(p);
    const { imageUrl, sourceUrl } = await persist(item, persistToTos);
    return { ...base, status: "ok", imageUrl, sourceUrl };
  } catch (e) {
    return { ...base, status: "error", error: e instanceof Error ? e.message : String(e) };
  }
}

// 限并发 map,保持输出顺序与输入一致
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) break;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Image Generation — 执行层(OpenAI GPT-image)。
 * t2i 走 /images/generations,i2i(有产品图)走 /images/edits;
 * 返回 base64 解码后转存 TOS。并发生成(默认 3,env IMAGE_CONCURRENCY 可调),
 * 逐张容错、保持顺序,不整体中断。
 */
export async function runImageGeneration(
  rawInput: unknown
): Promise<{ output: ImageGenerationOutput; meta: { promptVersion: string; model: string; concurrency: number; costUsd?: number } }> {
  const input = ImageGenerationInput.parse(rawInput ?? {});
  const model = process.env.IMAGE_MODEL || "gpt-image-2";
  const concurrency = Math.max(1, Number(process.env.IMAGE_CONCURRENCY) || 3);

  const images = await mapWithConcurrency(input.prompts, concurrency, (p) =>
    processOne(p, model, input.persistToTos)
  );

  const okCount = images.filter((i) => i.status === "ok").length;
  const output = ImageGenerationOutput.parse({
    images,
    okCount,
    errorCount: images.length - okCount,
  });
  // 仅按成功成图张数计费(失败的不计)。
  const costUsd = costImageUsd(model, okCount);
  return { output, meta: { promptVersion: PROMPT_VERSION, model, concurrency, costUsd } };
}
