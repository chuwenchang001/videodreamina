import { z } from "zod";
import { CATEGORY_IDS, AUDIENCE_IDS, REGION_IDS, PLATFORM_IDS } from "../ids.js";

// ── Input:Product Understanding 产物 + 投放线索 ─────────────────────────────
export const AudienceInput = z
  .object({
    productSummary: z.string().min(1),
    categoryId: z.enum(CATEGORY_IDS),
    sellingPoints: z.array(z.string()).default([]),
    platform: z.enum(PLATFORM_IDS).optional().describe("投放平台(影响主力人群)"),
    region: z.enum(REGION_IDS).optional().describe("已知投放地域(可选)"),
    audienceHint: z.string().optional().describe("运营给的人群提示(可选)"),
  })
  .passthrough();

export type AudienceInput = z.infer<typeof AudienceInput>;

// ── Output:喂给 Creative Strategy(audienceId/region/triggers/objections)──────
export const AudienceOutput = z.object({
  audienceId: z
    .enum(AUDIENCE_IDS)
    .describe("主目标人群 id,见 taxonomy.audience_psychology"),
  audienceConfidence: z.number().min(0).max(1),
  audienceReasoning: z.string().describe("为何是该人群(英文)"),
  secondaryAudiences: z
    .array(z.enum(AUDIENCE_IDS))
    .max(2)
    .describe("次要人群(0-2)"),
  region: z.enum(REGION_IDS).optional().describe("推断/回显的投放地域"),
  triggersToLeverage: z.array(z.string()).min(1).describe("要放大的心理触发点"),
  objectionsToDefuse: z.array(z.string()).describe("要化解的顾虑"),
  toneRecommendation: z.array(z.string()).describe("建议的语气/调性"),
});

export type AudienceOutput = z.infer<typeof AudienceOutput>;
