/**
 * Image Creative — 5-skill 图片广告生成管线的统一出口。
 *
 *   Product Understanding → Audience Understanding → Creative Strategy
 *   → Prompt Orchestration → Image Generation
 *
 * KB 在 ./kb,各 skill 在各自子目录,端到端编排见 ./pipeline。
 */

// 端到端
export {
  runImageCreativePipeline,
  ImageCreativePipelineInput,
  type ImageCreativePipelineInput as ImageCreativePipelineInputType,
} from "./pipeline.js";

// 共享枚举
export * from "./ids.js";

// 各 skill 的 run 入口
export { runImageProductUnderstanding } from "./product-understanding/index.js";
export { runAudienceUnderstanding } from "./audience-understanding/index.js";
export { runCreativeStrategy } from "./creative-strategy/index.js";
export { runPromptOrchestration } from "./prompt-orchestration/index.js";
export { runImageGeneration } from "./image-generation/index.js";

// 各 skill 的 schema(类型 + 校验)
export * as ProductUnderstandingSchema from "./product-understanding/schema.js";
export * as AudienceSchema from "./audience-understanding/schema.js";
export * as CreativeStrategySchema from "./creative-strategy/schema.js";
export * as PromptOrchestrationSchema from "./prompt-orchestration/schema.js";
export * as ImageGenerationSchema from "./image-generation/schema.js";

// KB(统一数据出口)
export * as KB from "./kb/index.js";
