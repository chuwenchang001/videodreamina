/**
 * ⑧ Strategy Decision Rules — pick the best creative angle(s) given
 *    (product_category × audience × platform × objective).
 *
 * Feeds the Creative Strategy Engine. Mirrors the convention of
 * product-understanding/decision-rules.ts + evaluation.ts, but typed so
 * the engine can score angle candidates deterministically.
 *
 * Scoring model (per candidate angle):
 *   base   = category_fit*W.category + platform_fit*W.platform
 *          + audience_fit*W.audience + objective_fit*W.objective   (each fit in 0..1)
 *   final  = base + Σ(matching SELECTION_RULES boost) − Σ(suppress ? penalty)
 *
 * All angle ids below MUST exist in image-creative/taxonomy.json -> creative_angles.
 * All platform ids match taxonomy.json -> platforms.
 */

export type Objective = "awareness" | "consideration" | "conversion";

/** A hard/soft rule that nudges angle selection. */
export interface SelectionRule {
  /** stable id for logging/debugging */
  id: string;
  /** when ALL present fields match the brief, the rule fires (omit a field = wildcard) */
  when: {
    category?: string;
    platform?: string;
    audience?: string;
    objective?: Objective;
  };
  /** angle ids to boost, with weight delta (typically 0.1–0.5) */
  boost: Record<string, number>;
  /** angle ids to push down (subtract SUPPRESS_PENALTY) */
  suppress?: string[];
}

/** Per-dimension weights for the base score (sum = 1). */
export const SCORING_WEIGHTS = {
  category_fit: 0.35,
  platform_fit: 0.25,
  audience_fit: 0.25,
  objective_fit: 0.15,
} as const;

/** How hard a `suppress` entry penalizes a candidate. */
export const SUPPRESS_PENALTY = 0.5;

/** Default funnel objective per platform when the brief doesn't specify one. */
export const PLATFORM_DEFAULT_OBJECTIVE: Record<string, Objective> = {
  tiktok: "awareness",
  instagram: "consideration",
  facebook: "conversion",
  shopee: "conversion",
  lazada: "conversion",
  youtube: "consideration",
  amazon: "conversion",
  douyin: "awareness",
  kuaishou: "conversion",
  shipinhao: "consideration",
  xiaohongshu: "consideration",
};

/** Generic angle bias by funnel stage (applied before category/platform rules). */
export const OBJECTIVE_ANGLE_BIAS: Record<Objective, Record<string, number>> = {
  awareness: { viral_hook: 0.3, emotional_storytelling: 0.2, aspirational_lifestyle: 0.2 },
  consideration: { product_focus: 0.3, comparison_superiority: 0.2, ingredient_focus: 0.2, social_proof: 0.2 },
  conversion: { discount_urgency: 0.3, social_proof: 0.2, problem_solution: 0.2 },
};

/**
 * Ordered rule set. Earlier rules are not "higher priority" — all matching
 * rules contribute additively; ordering is only for readability.
 */
export const SELECTION_RULES: SelectionRule[] = [
  // ── Platform character ──
  {
    id: "shopee-pushes-urgency",
    when: { platform: "shopee", objective: "conversion" },
    boost: { discount_urgency: 0.4, social_proof: 0.2 },
    suppress: ["minimal_editorial", "emotional_storytelling"],
  },
  {
    id: "lazada-pushes-urgency",
    when: { platform: "lazada", objective: "conversion" },
    boost: { discount_urgency: 0.4, social_proof: 0.2 },
    suppress: ["minimal_editorial", "emotional_storytelling"],
  },
  {
    id: "amazon-favors-clarity",
    when: { platform: "amazon" },
    boost: { product_focus: 0.4, comparison_superiority: 0.25, ingredient_focus: 0.15 },
    suppress: ["viral_hook"],
  },
  {
    id: "tiktok-favors-native-hooks",
    when: { platform: "tiktok" },
    boost: { viral_hook: 0.4, ugc_reaction: 0.3, before_after: 0.2 },
    suppress: ["minimal_editorial"],
  },
  {
    id: "douyin-favors-native-hooks",
    when: { platform: "douyin" },
    boost: { viral_hook: 0.4, ugc_reaction: 0.3, before_after: 0.2 },
    suppress: ["minimal_editorial"],
  },
  {
    id: "instagram-favors-premium",
    when: { platform: "instagram" },
    boost: { aspirational_lifestyle: 0.35, minimal_editorial: 0.3, product_focus: 0.15 },
    suppress: ["discount_urgency"],
  },
  {
    id: "facebook-favors-direct-response",
    when: { platform: "facebook" },
    boost: { problem_solution: 0.3, social_proof: 0.3, discount_urgency: 0.2 },
  },
  {
    id: "youtube-favors-information",
    when: { platform: "youtube" },
    boost: { product_focus: 0.3, comparison_superiority: 0.3, problem_solution: 0.2 },
    suppress: ["discount_urgency"],
  },
  {
    id: "kuaishou-favors-trust",
    when: { platform: "kuaishou" },
    boost: { social_proof: 0.3, problem_solution: 0.25, ugc_reaction: 0.25 },
    suppress: ["minimal_editorial", "luxury_vanity"],
  },
  {
    id: "shipinhao-favors-reputation",
    when: { platform: "shipinhao" },
    boost: { emotional_storytelling: 0.3, social_proof: 0.3, aspirational_lifestyle: 0.2 },
    suppress: ["discount_urgency"],
  },
  {
    id: "xiaohongshu-favors-authentic-notes",
    when: { platform: "xiaohongshu" },
    boost: { ugc_reaction: 0.3, ingredient_focus: 0.25, before_after: 0.2, minimal_editorial: 0.2 },
    suppress: ["discount_urgency"],
  },

  // ── Category character ──
  {
    id: "beauty-shows-results",
    when: { category: "beauty_skincare" },
    boost: { before_after: 0.35, ingredient_focus: 0.3, ugc_reaction: 0.2, luxury_vanity: 0.15 },
  },
  {
    id: "fashion-shows-lifestyle",
    when: { category: "fashion" },
    boost: { aspirational_lifestyle: 0.35, street_style: 0.3, minimal_editorial: 0.2 },
  },
  {
    id: "electronics-shows-product",
    when: { category: "electronics" },
    boost: { product_focus: 0.35, comparison_superiority: 0.3, future_lifestyle: 0.2 },
  },
  {
    id: "home-living-shows-warmth",
    when: { category: "home_living" },
    boost: { warm_lifestyle: 0.35, problem_solution: 0.25, family_comfort: 0.2 },
  },
  {
    id: "fitness-shows-transformation",
    when: { category: "fitness" },
    boost: { transformation: 0.35, performance: 0.3, discipline: 0.15 },
  },
  {
    id: "food-triggers-appetite",
    when: { category: "food_beverage" },
    boost: { appetite_trigger: 0.4, closeup_texture: 0.25, social_moment: 0.2 },
  },

  // ── Audience nuance (audience ids match taxonomy.json -> audience_psychology) ──
  {
    id: "young-female-likes-ugc",
    when: { audience: "female_18_24" },
    boost: { ugc_reaction: 0.25, viral_hook: 0.2 },
  },
  {
    id: "male-25-40-likes-performance",
    when: { audience: "male_25_40" },
    boost: { performance: 0.25, product_focus: 0.2, comparison_superiority: 0.15 },
  },
  {
    id: "parents-like-safety-story",
    when: { audience: "parents" },
    boost: { family_comfort: 0.3, emotional_storytelling: 0.2, problem_solution: 0.15 },
  },
];
