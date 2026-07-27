import { Prisma, SkillName, ArtifactKind } from "@prisma/client";

type Json = Prisma.InputJsonValue;

// 编排器在调用每个 Skill 时传入的上下文。
// Skill 不直接碰数据库,只读上游结果、产出自己的结果。
export interface SkillContext {
  runId: string;
  userId?: string | null; // 发起该 run 的账号(匿名 run 为 null);BYOM 等按账号取配置时用
  runInput: Json; // 用户初始输入(商品信息、需求等)
  // 上游已成功 Skill 的输出,按 SkillName 取用。例如:
  //   ctx.outputs.PRODUCT_UNDERSTANDING
  outputs: Partial<Record<SkillName, any>>;
}

// Skill 产出。output 落到 Step.output(JSONB);
// meta 是可观测信息;artifacts 落对象存储引用;finalVideoUrl 由 Skill4 设置。
export interface SkillResult {
  output: Json;
  meta?: {
    model?: string;
    promptVersion?: string;
    tokensInput?: number;
    tokensOutput?: number;
    costUsd?: number;
  };
  artifacts?: Array<{
    kind: ArtifactKind;
    tosKey: string;
    contentType?: string;
    sizeBytes?: number;
  }>;
  finalVideoUrl?: string;
}

// 所有 Skill 实现这个接口。编排器只认这个抽象,与具体实现解耦。
export interface Skill {
  name: SkillName;
  run(ctx: SkillContext): Promise<SkillResult>;
}
