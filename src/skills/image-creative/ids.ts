/**
 * Enum id tuples derived once from the Creative Taxonomy, shared by every
 * image-creative skill's schema so zod enums never drift from taxonomy.json.
 */
import { CREATIVE_TAXONOMY } from "./kb/index.js";

const keysOf = (o: Record<string, unknown>) =>
  Object.keys(o) as [string, ...string[]];

export const PLATFORM_IDS = keysOf(CREATIVE_TAXONOMY.platforms);
export const CATEGORY_IDS = keysOf(CREATIVE_TAXONOMY.product_categories);
export const ANGLE_IDS = keysOf(CREATIVE_TAXONOMY.creative_angles);
export const IMAGE_TYPE_IDS = keysOf(CREATIVE_TAXONOMY.image_types);
export const AUDIENCE_IDS = keysOf(CREATIVE_TAXONOMY.audience_psychology);
export const REGION_IDS = keysOf(CREATIVE_TAXONOMY.regional_preferences);
export const OBJECTIVE_IDS = ["awareness", "consideration", "conversion"] as const;
