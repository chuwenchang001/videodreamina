import {
  CREATIVE_TAXONOMY,
  PROMPT_TEMPLATES,
  VISUAL_STYLE_LEXICON,
  NEGATIVE_PROMPTS,
  COLOR_PALETTES,
  TYPOGRAPHY_CTA,
  MODEL_REGISTRY,
} from "../kb/index.js";
import {
  PromptOrchestrationInput,
  PromptOrchestrationOutput,
  type ResolvedPrompt,
} from "./schema.js";
import type { PlannedAsset } from "../creative-strategy/schema.js";
import { artDirectPrompts } from "./art-director.js";

export const PROMPT_VERSION = "img-po-v4-artdirector";

const rec = (x: unknown) => x as Record<string, any>;

// 从 model-registry 取某 type 的默认模型
function defaultModel(type: "text_to_image" | "image_to_image") {
  const models = (MODEL_REGISTRY.models as any[]) ?? [];
  return models.find((m) => m.type === type && m.default) ?? models.find((m) => m.type === type);
}

// 按 ratio 取像素 size,兜底 1024x1024
function sizeFor(model: any, ratio: string): string {
  return model?.size_map?.[ratio] ?? "1024x1024";
}

// 选配色板:优先匹配类目,其次地域/调性,最后第一个
function pickPalette(categoryId: string, region?: string, tone?: string): string {
  const palettes = (COLOR_PALETTES.palettes as any[]) ?? [];
  const score = (p: any) => {
    const b = p.best_for ?? {};
    let s = 0;
    if (b.categories?.includes(categoryId)) s += 2;
    if (region && b.regions?.includes(region)) s += 1;
    if (tone && b.tones?.includes(tone)) s += 1;
    return s;
  };
  const best = [...palettes].sort((a, b) => score(b) - score(a))[0];
  if (!best) return "";
  return `${(best.name ?? "palette").toLowerCase()} (${(best.hex ?? []).join(", ")})`;
}

// 取 CTA 文案(语种兜底 en)
function ctaText(language: string): string {
  const bank = rec(TYPOGRAPHY_CTA.cta_copy_bank);
  const list: string[] = bank[language] ?? bank.en ?? [];
  return list[0] ?? "Shop Now";
}

// 语种 → 文字渲染指令。图片模型默认渲染英文,必须显式要求画面文字用目标语种+母语脚本,
// 否则即便 CTA 文案是泰语也会被模型"翻译"回英文(见各模板大段英文 prompt)。
const TEXT_LANG: Record<string, { name: string; native: string }> = {
  en: { name: "English", native: "English" },
  zh: { name: "Simplified Chinese", native: "简体中文" },
  id: { name: "Indonesian", native: "Bahasa Indonesia" },
  th: { name: "Thai", native: "ภาษาไทย" },
  vi: { name: "Vietnamese", native: "Tiếng Việt" },
  ja: { name: "Japanese", native: "日本語" },
  ko: { name: "Korean", native: "한국어" },
  ms: { name: "Malay", native: "Bahasa Melayu" },
};
function languageClause(language: string): string {
  const l = TEXT_LANG[language];
  // 未知或英文:仍显式声明英文,避免模型乱用脚本
  if (!l || language === "en") return ", all on-image text rendered in English";
  return `, IMPORTANT typography rule: every piece of on-image text — headline, caption, label, badge, price tag and CTA — must be written in ${l.name} (${l.native}) script ONLY, correctly spelled; do NOT render any English or other-language words on the image`;
}

// 从 style_refs(如 "lighting.studio_softbox")解析出具体词
function resolveStyleRef(ref: string): string {
  const [dim, term] = ref.split(".");
  const lex = rec(VISUAL_STYLE_LEXICON.lexicon);
  if (term && lex[dim]?.includes(term)) return term;
  return term ?? ref;
}

// 找匹配模板:优先 promptTemplateId,其次 (imageType,angle[,ratio])
function findTemplate(asset: PlannedAsset): any | undefined {
  const tmpls = (PROMPT_TEMPLATES.templates as any[]) ?? [];
  if (asset.promptTemplateId) {
    const byId = tmpls.find((t) => t.id === asset.promptTemplateId);
    if (byId) return byId;
  }
  return (
    tmpls.find((t) => t.image_type === asset.imageType && t.angle === asset.angle && t.ratio === asset.ratio) ??
    tmpls.find((t) => t.image_type === asset.imageType && t.angle === asset.angle)
  );
}

// 每个 imageType 的兜底美术方向(当模板 style_refs / 类目 / angle 都没给出时使用)。
// 全部为 visual-style-lexicon 内的合法词,避免再退回词表第 0 项(macro_shot/premium 等)导致千篇一律。
const ART_DEFAULTS: Record<string, Record<string, string>> = {
  hero_image: { camera: "product_three_quarter", lighting: "studio_softbox", composition: "centered_hero", background: "seamless_gradient", mood: "premium" },
  benefit_image: { camera: "eye_level", lighting: "high_key", composition: "rule_of_thirds", background: "clean_white_studio", mood: "trustworthy" },
  social_proof_image: { camera: "eye_level", lighting: "natural_window_light", composition: "rule_of_thirds", background: "lifestyle_interior", mood: "cozy" },
  comparison_image: { camera: "eye_level", lighting: "high_key", composition: "vs_layout", background: "clean_white_studio", mood: "trustworthy" },
  promotion_image: { camera: "eye_level", lighting: "spotlight", composition: "diagonal_dynamic", background: "color_block", mood: "energetic" },
};

// 从模板 style_refs("dim.term")提取每个维度的建议词,如 { camera:"product_three_quarter", lighting:"studio_softbox" }
function styleRefMap(template: any): Record<string, string> {
  const m: Record<string, string> = {};
  for (const ref of template?.style_refs ?? []) {
    const [dim, term] = String(ref).split(".");
    if (dim && term && !(dim in m)) m[dim] = term;
  }
  return m;
}

// 组装占位符取值表
function buildVars(input: PromptOrchestrationInput, asset: PlannedAsset, template: any) {
  const cat = rec(CREATIVE_TAXONOMY.product_categories)[input.categoryId] ?? {};
  const angle = rec(CREATIVE_TAXONOMY.creative_angles)[asset.angle] ?? {};
  const lex = rec(VISUAL_STYLE_LEXICON.lexicon);
  const va = input.visualAttributes ?? {};
  const sr = styleRefMap(template);
  const def = ART_DEFAULTS[asset.imageType] ?? {};

  // 优先级:类目/angle 偏好 → 模板 style_refs → imageType 兜底 → 词表第 0 项。
  // 取第一个落在该维度词表内的候选,保证最终词合法且贴合本张图定位。
  // 取词并把下划线还原成空格(如 product_three_quarter → "product three quarter"),更贴近自然语言。
  const h = (s: string) => s.replace(/_/g, " ");
  const pick = (dim: string, ...candidates: (string | undefined)[]) => {
    for (const c of candidates) if (c && lex[dim]?.includes(c)) return h(c);
    return lex[dim]?.[0] ? h(lex[dim][0]) : "";
  };

  const productDescription = [
    input.productSummary,
    va.material,
    va.texture ? `${va.texture} texture` : undefined,
    va.finish ? `${va.finish} finish` : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  return {
    product_description: productDescription,
    material: va.material ?? "",
    texture: va.texture ?? "",
    finish: va.finish ?? "",
    benefit: asset.keyMessage,
    lighting: pick("lighting", (cat.preferred_lighting ?? [])[0], sr.lighting, def.lighting),
    composition: pick("composition", (angle.visual_patterns ?? [])[0], sr.composition, def.composition),
    camera: pick("camera", sr.camera, def.camera),
    background: pick("background", sr.background, def.background),
    mood: pick("mood", sr.mood, def.mood),
    color_palette: pickPalette(input.categoryId, input.region, input.brandTone),
    cta_text: ctaText(input.language),
  } as Record<string, string>;
}

// 把 {placeholder} 用取值表替换;未命中的占位符整段删除并清理多余逗号
function fillTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl
    .replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/,\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// 无匹配模板时的兜底:也写成连贯自然语言(gpt-image-2 对句子优于关键词串)。
function genericPrompt(vars: Record<string, string>): string {
  return fillTemplate(
    "A professional advertising photograph of {product_description}, shot {camera} on a {background} with {lighting}. {composition} composition, {mood} mood, color styling around {color_palette}. Photorealistic, true-to-life product, sharp focus, high detail, premium commercial quality.",
    vars
  );
}

// promotion 类型图片:把原价/折扣比例(% off)渲染成画面里的促销标(划线原价 + 现价 + 折扣角标)。
function promoClause(promotion?: {
  originalPrice?: string;
  discountPercent?: number;
}): string {
  if (!promotion) return "";
  const orig = (promotion.originalPrice ?? "").trim();
  const pct = promotion.discountPercent;
  const parts: string[] = [];
  if (orig && pct != null) {
    // 尝试从原价里解析数字算出现价(保留货币前缀/后缀);解析不出就只标 % off。
    const num = parseFloat(orig.replace(/[^0-9.]/g, ""));
    if (Number.isFinite(num)) {
      const sale = (num * (1 - pct / 100)).toFixed(2).replace(/\.00$/, "");
      const currency = orig.replace(/[0-9.,\s]/g, "");
      const saleStr = currency ? `${currency}${sale}` : sale;
      parts.push(
        `bold promotional sale badge: original price ${orig} shown crossed out, discounted price ${saleStr} highlighted, "${pct}% OFF" starburst sticker`
      );
    } else {
      parts.push(`bold promotional sale badge: original price ${orig} crossed out, "${pct}% OFF" starburst sticker`);
    }
  } else if (orig) {
    parts.push(`promotional price tag showing ${orig}`);
  } else if (pct != null) {
    parts.push(`bold "${pct}% OFF" promotional starburst sticker`);
  }
  return parts.length ? `, ${parts.join(", ")}, eye-catching limited-time offer layout` : "";
}

// 含 水印/logo/品牌/文字 的负向词会让模型把产品上真实的 logo、表盘文字当成要去除的对象抹掉。
// 有产品参考图(图生图)时必须保留真实品牌信息,故过滤掉这些词。
const BRANDING_NEG_RE = /watermark|logo|brand|signage/i;
function negativeFor(categoryId: string, preserveBranding = false): string {
  const n = rec(NEGATIVE_PROMPTS.negative);
  let terms: string[] = [
    ...(n.global ?? []),
    ...((n.by_category ?? {})[categoryId] ?? []),
    ...(n.brand_safety ?? []),
  ];
  if (preserveBranding) terms = terms.filter((t) => !BRANDING_NEG_RE.test(String(t)));
  return terms.join(", ");
}

// 图生图时的强保真指令:逐像素保留产品真实品牌(logo/表盘文字/刻字等),且品牌文字不受上面
// "画面文字用目标语种"规则约束(广告文案才用目标语种,产品自带品牌保持原样)。
const PRESERVE_BRANDING_CLAUSE =
  ", CRITICAL product fidelity: reproduce the product EXACTLY as in the reference image — keep its logo, brand name, dial markings, engraved text and every printed label pixel-faithful and in their ORIGINAL language; never remove, blur, translate, redraw or replace any branding or text printed on the product itself (the on-image language rule above applies ONLY to added marketing copy/captions/CTA, NOT to the product's own branding)";

/**
 * Prompt Orchestration — 确定性把 Creative Strategy 的 assetPlan → 可直接生成的 prompt。
 * 不调 LLM:用模板 + 风格/配色/负向/画幅 KB 拼装,稳定、可测、零额外成本。
 */
// 确定性模板路径:匹配模板 → 填占位符 → 补额外风格词。LLM 美术指导失败时的回退。
function templatePrompt(input: PromptOrchestrationInput, asset: PlannedAsset): { positive: string; templateId?: string } {
  const template = findTemplate(asset);
  const vars = buildVars(input, asset, template);
  const positive = template ? fillTemplate(template.template, vars) : genericPrompt(vars);
  // 只补充「句子里没体现的」额外风格维度(render_style/color_grading/quality_tags)。
  const EXTRA_REF_DIMS = new Set(["render_style", "color_grading", "quality_tags"]);
  const refs = (template?.style_refs ?? [])
    .filter((r: string) => EXTRA_REF_DIMS.has(String(r).split(".")[0]))
    .map(resolveStyleRef)
    .filter(Boolean)
    .map((s: string) => s.replace(/_/g, " "));
  const withRefs = refs.length ? `${positive} Styling: ${[...new Set(refs)].join(", ")}.` : positive;
  return { positive: withRefs, templateId: template?.id };
}

export async function runPromptOrchestration(rawInput: unknown): Promise<{
  output: PromptOrchestrationOutput;
  meta: { promptVersion: string; artDirector: boolean };
}> {
  const input = PromptOrchestrationInput.parse(rawInput ?? {});
  const useI2I = Boolean(input.productImageUrl);
  const model = defaultModel(useI2I ? "image_to_image" : "text_to_image");
  const palette = pickPalette(input.categoryId, input.region, input.brandTone);

  // P1:LLM 美术指导为每张图量身写 prompt(看得到产品图);失败则回退确定性模板。
  let aiPrompts: string[] | null = null;
  try {
    aiPrompts = await artDirectPrompts(input, palette);
  } catch (e) {
    console.warn(`  [img-po] 美术指导失败,回退模板: ${e instanceof Error ? e.message : e}`);
  }

  const prompts: ResolvedPrompt[] = input.assetPlan.map((asset, i) => {
    // 核心正向 prompt:优先用 LLM 产出,缺失则回退确定性模板。
    const ai = aiPrompts?.[i]?.trim();
    const fallback = ai ? null : templatePrompt(input, asset);
    let positivePrompt = ai || fallback!.positive;
    const templateId = ai ? "llm-art-director" : fallback!.templateId;

    // —— 以下护栏对两条路径都强制施加,保证一致性 ——
    // promotion 类型 + 有促销信息 → 把促销标渲染进 prompt
    if (asset.imageType === "promotion_image") {
      positivePrompt += promoClause(input.promotion);
    }
    // 强制画面文字语种(仅约束新增广告文案)
    positivePrompt += languageClause(input.language);
    // 图生图:强制逐像素保留产品真实品牌(放最末,优先级最高)
    if (useI2I) positivePrompt += PRESERVE_BRANDING_CLAUSE;

    return {
      imageType: asset.imageType,
      angle: asset.angle,
      ratio: asset.ratio,
      modelId: model?.id ?? "PLACEHOLDER_IMAGE_MODEL_ID",
      modelType: useI2I ? "image_to_image" : "text_to_image",
      size: sizeFor(model, asset.ratio),
      positivePrompt,
      negativePrompt: negativeFor(input.categoryId, useI2I),
      referenceImageUrl: useI2I ? input.productImageUrl : undefined,
      templateId,
      seed: -1,
    };
  });

  const usedArtDirector = Boolean(aiPrompts && aiPrompts.some((p) => p));
  const output = PromptOrchestrationOutput.parse({ prompts });
  return { output, meta: { promptVersion: PROMPT_VERSION, artDirector: usedArtDirector } };
}
