import {
  CREATIVE_TAXONOMY,
  CREATIVE_FRAMEWORKS,
  PROMPT_TEMPLATES,
  AD_COMPLIANCE,
  GENERATION_GUARDRAILS,
  SELECTION_RULES,
  SCORING_WEIGHTS,
  SUPPRESS_PENALTY,
  PLATFORM_DEFAULT_OBJECTIVE,
  OBJECTIVE_ANGLE_BIAS,
  type Objective,
  type SelectionRule,
} from "../kb/index.js";
import type { CreativeStrategyInput } from "./schema.js";

// JSON imports have narrow literal shapes; we index them dynamically by id.
const rec = (x: unknown) => x as Record<string, any>;

// ── System Prompt:角色 + 打分模型 + 输出纪律(稳定,可缓存)──────────────────
export const SYSTEM_PROMPT = `You are a senior creative strategist for e-commerce ad IMAGES.
Given a product, its audience, the target platform and a marketing objective, you decide the
image creative strategy: rank creative angles, pick a copy/visual framework, and produce a
concrete plan of images to generate that a downstream Prompt Orchestration step can execute.

SCORING MODEL (apply it deterministically per candidate angle):
  base    = categoryFit*${SCORING_WEIGHTS.category_fit}
          + platformFit*${SCORING_WEIGHTS.platform_fit}
          + audienceFit*${SCORING_WEIGHTS.audience_fit}
          + objectiveFit*${SCORING_WEIGHTS.objective_fit}     (each *Fit in 0..1)
  ruleBoost = Σ(matching rule boosts) − ${SUPPRESS_PENALTY} per matching suppress
  finalScore = base + ruleBoost
The matching SELECTION_RULES and the objective bias for THIS brief are given in the user message —
use exactly those numbers; do not invent other rules.

DISCIPLINE:
- Only use angle ids, image_type ids, platform ids and category ids that appear in the provided KB.
- assetPlan length MUST equal the requested asset count; order it best-first (first = hero).
- Every ratio MUST be one of the platform's preferred_ratios.
- Free-text fields (rationale, why, insights) in English to match the downstream image-prompt domain.
- Return exactly ONE JSON object. No markdown, no code fences, no extra prose.`;

// 解析最终目标:输入优先,否则用平台默认
export function resolveObjective(input: CreativeStrategyInput): Objective {
  return (
    (input.objective as Objective | undefined) ??
    PLATFORM_DEFAULT_OBJECTIVE[input.platform] ??
    "conversion"
  );
}

// 命中当前 brief 的选角规则(when 中出现的字段必须全部匹配)
export function matchingRules(
  input: CreativeStrategyInput,
  objective: Objective
): SelectionRule[] {
  return SELECTION_RULES.filter((r) => {
    const w = r.when;
    if (w.platform && w.platform !== input.platform) return false;
    if (w.category && w.category !== input.categoryId) return false;
    if (w.audience && w.audience !== input.audienceId) return false;
    if (w.objective && w.objective !== objective) return false;
    return true;
  });
}

// ── KB 渲染(只注入与本次 brief 相关的切片以省 token)────────────────────────
function renderPlatform(platformId: string): string {
  const p = rec(CREATIVE_TAXONOMY.platforms)[platformId];
  if (!p) return `(unknown platform ${platformId})`;
  return `Platform [${platformId}]
- style_traits: ${p.style_traits.join(", ")}
- preferred_ratios: ${p.preferred_ratios.join(", ")}
- visual_density: ${p.visual_density}
- cta_style: ${p.cta_style.join(", ")}`;
}

function renderCategory(categoryId: string): string {
  const c = rec(CREATIVE_TAXONOMY.product_categories)[categoryId];
  if (!c) return `(unknown category ${categoryId})`;
  return `Category [${categoryId}]
- recommended_angles: ${c.recommended_angles.join(", ")}
- preferred_lighting: ${c.preferred_lighting.join(", ")}
- preferred_colors: ${c.preferred_colors.join(", ")}
- visual_keywords: ${c.visual_keywords.join(", ")}`;
}

function renderAudience(audienceId?: string): string {
  if (!audienceId) return "(no specific audience supplied)";
  const a = rec(CREATIVE_TAXONOMY.audience_psychology)[audienceId];
  if (!a) return `(unknown audience ${audienceId})`;
  return `Audience [${audienceId}]
- triggers: ${a.triggers.join(", ")}
- visual_preferences: ${a.visual_preferences.join(", ")}`;
}

function renderRegion(region?: string): string {
  if (!region) return "(no specific region supplied)";
  const r = rec(CREATIVE_TAXONOMY.regional_preferences)[region];
  if (!r) return `(unknown region ${region})`;
  return `Region [${region}]: ${r.traits.join(", ")}`;
}

// 候选角度池:类目推荐角 ∪ 目标偏置角,给出定义供模型理解
function renderAngles(input: CreativeStrategyInput, objective: Objective): string {
  const c = rec(CREATIVE_TAXONOMY.product_categories)[input.categoryId];
  const pool = new Set<string>([
    ...((c?.recommended_angles as string[]) ?? []),
    ...Object.keys(OBJECTIVE_ANGLE_BIAS[objective]),
  ]);
  const angles = rec(CREATIVE_TAXONOMY.creative_angles);
  return [...pool]
    .map((id) => {
      const a = angles[id];
      return a ? `- ${id}: ${a.description} (best_for: ${a.best_for.join("/")})` : `- ${id}`;
    })
    .join("\n");
}

function renderImageTypes(input: CreativeStrategyInput): string {
  const it = rec(CREATIVE_TAXONOMY.image_types);
  const all = Object.keys(it)
    .map((k) => `- ${k}: ${it[k].goal} (importance: ${it[k].importance})`)
    .join("\n");

  // 用户多选限定:每个资产的 imageType 必须只从该集合里选,并尽量覆盖所选类型。
  const pref = input.preferredImageTypes ?? [];
  if (pref.length) {
    const promoNote =
      pref.includes("promotion_image") && input.promotion
        ? `\nFor any "promotion_image" asset, build a sale/discount visual: original price ${input.promotion.originalPrice ?? "(unspecified)"}${
            input.promotion.discountPercent != null ? `, ${input.promotion.discountPercent}% OFF` : ""
          }. Make the offer the focal point.`
        : "";
    return `${all}\n\nHARD CONSTRAINT: every asset's imageType MUST be one of [${pref.join(
      ", "
    )}] — do NOT use any other imageType. Produce EXACTLY 2 assets for EACH of these chosen types (so the assetPlan has exactly ${input.assetCount} items total = 2 × ${pref.length} types); the 2 assets of the same type must use different creative angles for variety. First item is still the strongest/hero among them.${promoNote}`;
  }
  return all;
}

function renderFrameworks(): string {
  const f = rec(CREATIVE_FRAMEWORKS.frameworks);
  return Object.keys(f)
    .map((k) => `- ${k} (${f[k].full_name}): stages ${f[k].stages.join(" → ")}; best_for ${f[k].best_for.join("/")}`)
    .join("\n");
}

// 可复用模板:优先列出与候选角度/平台比例相关的
function renderTemplates(input: CreativeStrategyInput): string {
  const ratios: string[] = rec(CREATIVE_TAXONOMY.platforms)[input.platform]?.preferred_ratios ?? [];
  return (PROMPT_TEMPLATES.templates as any[])
    .filter((t) => ratios.length === 0 || ratios.includes(t.ratio))
    .map((t) => `- ${t.id} [image_type=${t.image_type}, angle=${t.angle}, ratio=${t.ratio}]`)
    .join("\n");
}

function renderScoring(input: CreativeStrategyInput, objective: Objective): string {
  const rules = matchingRules(input, objective);
  const rulesText = rules.length
    ? rules
        .map((r) => {
          const boosts = Object.entries(r.boost)
            .map(([a, v]) => `${a}+${v}`)
            .join(", ");
          const supp = r.suppress?.length ? `; suppress ${r.suppress.join(", ")} (−${SUPPRESS_PENALTY} each)` : "";
          return `- [${r.id}] boost ${boosts}${supp}`;
        })
        .join("\n")
    : "(no platform/category/audience rules matched — use base + objective bias only)";

  const bias = Object.entries(OBJECTIVE_ANGLE_BIAS[objective])
    .map(([a, v]) => `${a}+${v}`)
    .join(", ");

  return `Objective bias (${objective}): ${bias}
Matching SELECTION_RULES for this brief:
${rulesText}`;
}

function renderCompliance(input: CreativeStrategyInput): string {
  const platPolicy = rec(rec(AD_COMPLIANCE.platforms)[input.platform] ?? {});
  const claimRules = rec(AD_COMPLIANCE.claim_rules)[input.categoryId];
  const regulated = rec(GENERATION_GUARDRAILS.regulated_categories)[input.categoryId];
  const lines: string[] = [];
  if (platPolicy.prohibited) lines.push(`platform.prohibited: ${platPolicy.prohibited.join(", ")}`);
  if (claimRules?.banned_phrases) lines.push(`banned_phrases: ${claimRules.banned_phrases.join(", ")}`);
  if (claimRules?.required_disclaimers) lines.push(`required_disclaimers: ${claimRules.required_disclaimers.join(", ")}`);
  if (regulated) lines.push(`regulated_category_rules: ${regulated.join(", ")}`);
  return lines.length ? lines.join("\n") : "(no specific compliance rules for this platform/category)";
}

// ── User Prompt:注入相关 KB + 打分依据 + 本次输入 ───────────────────────────
export function buildUserPrompt(input: CreativeStrategyInput): string {
  const objective = resolveObjective(input);
  const imageNote = input.productImageUrl
    ? "\nA real product image is attached (image-to-image downstream). Keep the plan faithful to the actual product."
    : "";

  return `Produce an image creative strategy brief for the following brief.${imageNote}

== Marketing objective ==
${objective}${input.objective ? "" : " (defaulted from platform)"}

== Platform KB ==
${renderPlatform(input.platform)}

== Category KB ==
${renderCategory(input.categoryId)}

== Audience KB ==
${renderAudience(input.audienceId)}

== Region KB ==
${renderRegion(input.region)}

== Candidate creative angles (choose from these ids) ==
${renderAngles(input, objective)}

== Image types (plan a mix appropriate to the funnel) ==
${renderImageTypes(input)}

== Creative frameworks (pick exactly one) ==
${renderFrameworks()}

== Reusable prompt templates (suggest promptTemplateId where it fits) ==
${renderTemplates(input)}

== Scoring inputs (apply these exact boosts) ==
${renderScoring(input, objective)}

== Compliance to respect (fill complianceFlags) ==
${renderCompliance(input)}

== This brief ==
${JSON.stringify(
  {
    productSummary: input.productSummary,
    categoryId: input.categoryId,
    sellingPoints: input.sellingPoints,
    painPointsSolved: input.painPointsSolved,
    audienceId: input.audienceId,
    region: input.region,
    platform: input.platform,
    objective,
    brandTone: input.brandTone,
    assetCount: input.assetCount,
  },
  null,
  2
)}

Return exactly one JSON object with these EXACT keys (camelCase, no extras):
{
  "objective": "${objective}",
  "framework": { "id": string (a framework id above), "why": string },
  "audienceInsight": {
    "triggersToLeverage": string[], "objectionsToDefuse": string[], "regionalNotes": string[]
  },
  "rankedAngles": [   // at least 3, sorted by finalScore desc
    { "angle": angle id, "categoryFit": 0..1, "platformFit": 0..1, "audienceFit": 0..1,
      "objectiveFit": 0..1, "ruleBoost": number, "finalScore": number, "rationale": string }
  ],
  "assetPlan": [   // EXACTLY ${input.assetCount} item(s), best-first (first = hero)
    { "imageType": image_type id, "angle": angle id, "ratio": one of the platform's preferred_ratios,
      "goal": string, "keyMessage": string, "promptTemplateId": string (optional, only if a listed template matches),
      "finalScore": number, "rationale": string }
  ],
  "complianceFlags": string[]
}
Apply the scoring model with the exact boosts given above. No markdown, no code fences.`;
}
