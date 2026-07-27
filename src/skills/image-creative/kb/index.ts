/**
 * Unified entry for the Image Creative knowledge bases.
 *
 * The 5 skills (Product Understanding, Audience Understanding, Creative Strategy
 * Engine, Prompt Orchestration, Image Generation) import everything from here:
 *
 *   import { CREATIVE_TAXONOMY, PROMPT_TEMPLATES, SELECTION_RULES } from "@backend/skills/image-creative/kb";
 *
 * Note: JSON KBs carry self-documenting "_"-prefixed meta keys (_fields,
 * _placeholder_sources, _meta). Consumers should ignore keys starting with "_".
 */

// ── Creative Taxonomy (parent dir) ──
import CREATIVE_TAXONOMY from "../taxonomy.json";

// ── Product Understanding ──
import VISUAL_ATTRIBUTES from "./visual-attributes.json";

// ── Audience Understanding ──
import AUDIENCE_PERSONAS from "./audience-personas.json";
import CULTURAL_REGIONAL from "./cultural-regional.json";

// ── Creative Strategy Engine ──
import CREATIVE_FRAMEWORKS from "./creative-frameworks.json";

// ── Prompt Orchestration ──
import PROMPT_TEMPLATES from "./prompt-templates.json";
import VISUAL_STYLE_LEXICON from "./visual-style-lexicon.json";
import NEGATIVE_PROMPTS from "./negative-prompts.json";
import CANVAS_SPECS from "./canvas-specs.json";
import TYPOGRAPHY_CTA from "./typography-cta.json";
import COLOR_PALETTES from "./color-palettes.json";
import MODEL_PROMPT_SYNTAX from "./model-prompt-syntax.json";

// ── Image Generation ──
import MODEL_REGISTRY from "./model-registry.json";
import GENERATION_GUARDRAILS from "./generation-guardrails.json";
import QA_RUBRIC from "./qa-rubric.json";

// ── Cross-cutting ──
import AD_COMPLIANCE from "./ad-compliance.json";

// Strategy decision rules (typed, code KB)
export {
  type Objective,
  type SelectionRule,
  SCORING_WEIGHTS,
  SUPPRESS_PENALTY,
  PLATFORM_DEFAULT_OBJECTIVE,
  OBJECTIVE_ANGLE_BIAS,
  SELECTION_RULES,
} from "./strategy-rules.js";

export {
  CREATIVE_TAXONOMY,
  VISUAL_ATTRIBUTES,
  AUDIENCE_PERSONAS,
  CULTURAL_REGIONAL,
  CREATIVE_FRAMEWORKS,
  PROMPT_TEMPLATES,
  VISUAL_STYLE_LEXICON,
  NEGATIVE_PROMPTS,
  CANVAS_SPECS,
  TYPOGRAPHY_CTA,
  COLOR_PALETTES,
  MODEL_PROMPT_SYNTAX,
  MODEL_REGISTRY,
  GENERATION_GUARDRAILS,
  QA_RUBRIC,
  AD_COMPLIANCE,
};

/** Convenience bundle of every data KB (excludes the typed strategy-rules). */
export const IMAGE_CREATIVE_KB = {
  CREATIVE_TAXONOMY,
  VISUAL_ATTRIBUTES,
  AUDIENCE_PERSONAS,
  CULTURAL_REGIONAL,
  CREATIVE_FRAMEWORKS,
  PROMPT_TEMPLATES,
  VISUAL_STYLE_LEXICON,
  NEGATIVE_PROMPTS,
  CANVAS_SPECS,
  TYPOGRAPHY_CTA,
  COLOR_PALETTES,
  MODEL_PROMPT_SYNTAX,
  MODEL_REGISTRY,
  GENERATION_GUARDRAILS,
  QA_RUBRIC,
  AD_COMPLIANCE,
} as const;
