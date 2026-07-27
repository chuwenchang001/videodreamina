import { CREATIVE_TAXONOMY, AUDIENCE_PERSONAS, CULTURAL_REGIONAL } from "../kb/index.js";
import type { AudienceInput } from "./schema.js";

const rec = (x: unknown) => x as Record<string, any>;

export const SYSTEM_PROMPT = `You are an audience strategist for an AI e-commerce ad-image pipeline.
Given a product and the target platform/region, choose the primary audience segment, name the
psychological triggers to leverage and the objections to defuse, and recommend a tone.

DISCIPLINE:
- audienceId and secondaryAudiences MUST be ids from the provided audience segments.
- region (if you output one) MUST be one of the provided region ids.
- Free-text fields in English to match the downstream image-prompt domain.
- Return exactly ONE JSON object. No markdown, no code fences, no extra prose.`;

function renderAudiences(): string {
  const a = rec(CREATIVE_TAXONOMY.audience_psychology);
  return Object.keys(a)
    .map((k) => `- ${k}: triggers=${a[k].triggers.join("/")}; visual_preferences=${a[k].visual_preferences.join("/")}`)
    .join("\n");
}

function renderRegions(): string {
  const r = rec(CREATIVE_TAXONOMY.regional_preferences);
  return Object.keys(r)
    .map((k) => `- ${k}: ${r[k].traits.join(", ")}`)
    .join("\n");
}

function renderPersonaHints(): string {
  const personas = (AUDIENCE_PERSONAS.personas as any[]) ?? [];
  if (!personas.length) return "(no extended personas)";
  return personas
    .map((p) => `- ${p.id}: triggers=${(p.triggers ?? []).join("/")}; objections=${(p.objections ?? []).join("/")}`)
    .join("\n");
}

function renderRegionDetail(region?: string): string {
  if (!region) return "";
  const r = rec(CULTURAL_REGIONAL.regions)[region];
  if (!r) return "";
  return `\n== Cultural notes for ${region} ==\n${JSON.stringify(r)}\n`;
}

export function buildUserPrompt(input: AudienceInput): string {
  return `Pick the audience and the persuasion levers for this brief.

== Audience segments (choose ids from here) ==
${renderAudiences()}

== Extended persona hints (objections live here) ==
${renderPersonaHints()}

== Region ids ==
${renderRegions()}
${renderRegionDetail(input.region)}
== This brief ==
${JSON.stringify(
  {
    productSummary: input.productSummary,
    categoryId: input.categoryId,
    sellingPoints: input.sellingPoints,
    platform: input.platform,
    region: input.region,
    audienceHint: input.audienceHint,
  },
  null,
  2
)}

Return exactly one JSON object with these EXACT keys (camelCase, no extras):
{
  "audienceId": one of the audience ids above,
  "audienceConfidence": number 0..1,
  "audienceReasoning": string,
  "secondaryAudiences": string[]   // 0 to 2 audience ids,
  "region": one of the region ids above (omit if unknown),
  "triggersToLeverage": string[]   // at least 1,
  "objectionsToDefuse": string[],
  "toneRecommendation": string[]
}
No markdown, no code fences.`;
}
