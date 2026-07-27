import type { Skill } from "./types.js";
import { productUnderstanding } from "./product-understanding/index.js";
import { creative } from "./creative.js";
import { videoGeneration } from "./video-generation.js";
import { subtitleBurn } from "./subtitle-burn.js";

// Skill 注册表 / 默认 pipeline 顺序。全部为真实实现。
// 合并说明:原 Skill2(创意概念)与 Skill3(分镜脚本)已合并为 creative 一步,
// 它承接 Skill1 决策并直接产出可生成的分镜脚本。
export const DEFAULT_PIPELINE: Skill[] = [
  productUnderstanding, // Skill1 ← 理解商品 + 创意决策(平台×视频类型)
  creative, // Skill2 ← 承接决策,直接产出分镜脚本(含时长决策)
  videoGeneration, // Skill3 ← 生成视频(seedance)
  subtitleBurn, // Skill4 ← 调外部服务给成片烧入字幕,覆盖为最终成片
];

export { productUnderstanding, creative, videoGeneration, subtitleBurn };
export type { Skill };
