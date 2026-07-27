import { CREATIVE_TAXONOMY, VISUAL_ATTRIBUTES } from "../kb/index.js";
import type { ImageProductInput } from "./schema.js";

const rec = (x: unknown) => x as Record<string, any>;

export const SYSTEM_PROMPT = `You are a product analyst for an AI e-commerce ad-image pipeline.
From a product description (and image when provided) you must:
1. Classify the product into exactly one of the given image categories.
2. Summarize it and extract selling points and the pain points it solves.
3. Describe the product visually using ONLY the controlled vocabulary provided —
   these visual attributes drive faithful image generation downstream.

DISCIPLINE:
- Every visualAttributes value MUST be chosen from the matching attribute list (use the exact strings).
- heroVisualFeatures: 0-3 items from attributes.hero_visual_feature.
- Return exactly ONE JSON object. No markdown, no code fences, no extra prose.`;

function renderCategories(): string {
  const c = rec(CREATIVE_TAXONOMY.product_categories);
  return Object.keys(c)
    .map(
      (k) =>
        `- ${k}: angles=${c[k].recommended_angles.join("/")}; colors=${c[k].preferred_colors.join("/")}; keywords=${c[k].visual_keywords.join("/")}`
    )
    .join("\n");
}

function renderAttributeLexicon(): string {
  const a = rec(VISUAL_ATTRIBUTES.attributes);
  return Object.keys(a)
    .map((dim) => `- ${dim}: ${a[dim].join(", ")}`)
    .join("\n");
}

export function buildUserPrompt(input: ImageProductInput): string {
  const imageNote = input.productImageUrl
    ? "\nA product image is attached — base the visual attributes on what you actually see."
    : "\nNo image attached — infer visual attributes from the description.";

  return `Analyze the product below.${imageNote}

== Image categories (pick exactly one id) ==
${renderCategories()}

== Visual attribute lexicon (choose values ONLY from these) ==
${renderAttributeLexicon()}

== Product ==
${JSON.stringify(
  {
    product: input.product,
    features: input.features,
    brandTone: input.brandTone,
  },
  null,
  2
)}

Return exactly one JSON object with these EXACT keys (camelCase, no extras):
{
  "productSummary": string,
  "categoryId": one of the category ids above,
  "categoryConfidence": number 0..1,
  "categoryReasoning": string,
  "sellingPoints": string[]   // 3 to 6 items,
  "painPointsSolved": string[],
  "visualAttributes": {
    "material": string, "finish": string, "formFactor": string,
    "shapeSilhouette": string, "primaryColorFamily": string, "texture": string,
    "transparency": string, "scaleCue": string,
    "heroVisualFeatures": string[]   // 0 to 3 items
  }
}
All visualAttributes values MUST come from the lexicon above. No markdown, no code fences.`;
}
