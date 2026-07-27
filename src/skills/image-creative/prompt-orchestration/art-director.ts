import { z } from "zod";
import { completeJson } from "../../../llm/openai.js";
import type { PromptOrchestrationInput } from "./schema.js";

// P1 美术指导(LLM):为每张图量身写一段摄影级自然语言 prompt。
// 看得到产品图(多模态),按 imageType×angle 给出具体场景,彻底摆脱"23 angle 只有 8 模板"的覆盖限制。
export const ART_DIRECTOR_VERSION = "img-ad-v1";

const ArtDirectorOutput = z.object({
  prompts: z
    .array(
      z.object({
        index: z.number().int(),
        positivePrompt: z.string().min(1),
      })
    )
    .min(1),
});

// 每种 imageType 的美术方向要点 → 让每张图定位清晰、不串味。
const IMAGE_TYPE_BRIEF: Record<string, string> = {
  hero_image:
    "The flagship product shot. Make the product the unmistakable hero — a clean premium studio shot or an aspirational lifestyle scene. Flawless, scroll-stopping, brand-defining.",
  benefit_image:
    "Visually PROVE one concrete benefit/feature. Show the product in action, a demonstration, or a clear before/after so the benefit is obvious without reading any text.",
  social_proof_image:
    "Authentic UGC feel — a real customer using/holding the product, shot like a candid phone photo, slightly imperfect and relatable. Leave room for a rating/review overlay.",
  comparison_image:
    "A clear side-by-side showing the product's superiority over an ordinary alternative; strong visual contrast, clean infographic style.",
  promotion_image:
    "A bold, high-energy sale layout that grabs attention; leave clear space for a discount badge and CTA; vibrant and scroll-stopping.",
};

const SYSTEM = `You are a world-class advertising art director and prompt engineer for the gpt-image-2 image model.
For EACH requested ad image, write ONE vivid, photographic, natural-language prompt (3-6 sentences) that the image model will render into a high-converting e-commerce ad.

HARD RULES:
- Write coherent descriptive sentences, NOT comma-separated keyword lists.
- Make each prompt highly specific to THIS exact product (use the attached product photo if provided) and THIS image type & angle. No generic filler that could apply to any product.
- Cover, woven naturally into prose: the product subject with its real visual attributes, the scene/background, camera angle & composition, lighting, mood, and the single marketing message this image must land.
- Respect the given color palette and brand tone; compose for the requested aspect ratio.
- Photorealistic, premium commercial advertising quality.
- Do NOT add any on-image text, captions, headlines, watermark, logo or typography instructions — those are appended downstream. Describe ONLY the photographic scene.
- Return exactly one JSON object: {"prompts":[{"index":<n>,"positivePrompt":"<text>"}]}, one entry per requested image, keeping the same indexes. No markdown, no code fences.`;

function buildUser(input: PromptOrchestrationInput, palette: string): string {
  const imageNote = input.productImageUrl
    ? "A real product photo is attached — base the product's exact look (shape, color, material, logo, markings) on it."
    : "No product photo attached — infer the product's look from the description.";

  const va = input.visualAttributes ?? {};
  const requestedTypes = [...new Set(input.assetPlan.map((a) => a.imageType))];
  const briefs = requestedTypes
    .map((t) => `- ${t}: ${IMAGE_TYPE_BRIEF[t] ?? ""}`)
    .join("\n");

  const assetLines = input.assetPlan
    .map(
      (a, i) =>
        `[index ${i}] type=${a.imageType}, angle=${a.angle}, ratio=${a.ratio}, message="${a.keyMessage ?? ""}"`
    )
    .join("\n");

  return `Write ad-image prompts for the product below. ${imageNote}

== Product ==
${JSON.stringify(
  {
    productSummary: input.productSummary,
    categoryId: input.categoryId,
    visualAttributes: va,
    brandTone: input.brandTone,
    region: input.region,
  },
  null,
  2
)}

== Color palette to use (keep the image coherent with these colors) ==
${palette}

== Image-type art direction (follow the brief for each type) ==
${briefs}

== Requested images — write ONE prompt each, keep the index ==
${assetLines}`;
}

// 返回与 assetPlan 顺序对齐的 positivePrompt 数组(缺失项为空串,由上游回退模板)。
export async function artDirectPrompts(
  input: PromptOrchestrationInput,
  palette: string
): Promise<string[]> {
  const { data } = await completeJson({
    schema: ArtDirectorOutput,
    system: SYSTEM,
    user: buildUser(input, palette),
    images: input.productImageUrl ? [input.productImageUrl] : undefined,
    temperature: 0.8, // 创意类:略高温保证多样性(同类型两张不雷同)
  });

  const out: string[] = new Array(input.assetPlan.length).fill("");
  for (const p of data.prompts) {
    if (p.index >= 0 && p.index < out.length) out[p.index] = p.positivePrompt.trim();
  }
  return out;
}
