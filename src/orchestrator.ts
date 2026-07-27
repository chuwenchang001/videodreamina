import { SkillName, StepStatus } from "@prisma/client";
import {
  markRunRunning,
  startStep,
  completeStep,
  failStep,
  completeRun,
  failRun,
  addArtifact,
  getRunDetail,
} from "./repo.js";
import type { Skill, SkillContext } from "./skills/types.js";
import { DEFAULT_PIPELINE } from "./skills/index.js";
import { recordVideoUsage } from "./billing/subscription.js";

export interface PipelineResult {
  runId: string;
  status: "SUCCEEDED" | "FAILED";
  ranSkills: SkillName[];
  skippedSkills: SkillName[]; // 因已成功而跳过(断点续跑)
  failedSkill?: SkillName;
  error?: string;
}

/**
 * 顺序执行一个 run 的 Skill pipeline。
 *
 * 设计要点:
 *  - 断点续跑:已 SUCCEEDED 的 step 直接复用其 output,不重跑(省钱、可恢复)。
 *  - 失败即停:某个 Skill 抛错 → 记 failStep + failRun,停止后续步骤。
 *  - 数据驱动:每步的输入/输出/成本/耗时全部落库,中间过程可追溯。
 */
export async function runPipeline(
  runId: string,
  skills: Skill[] = DEFAULT_PIPELINE
): Promise<PipelineResult> {
  const run = await getRunDetail(runId);
  if (!run) throw new Error(`Run not found: ${runId}`);

  await markRunRunning(runId);

  // 用已成功的历史步骤给 outputs 打底,支持断点续跑
  const outputs: SkillContext["outputs"] = {};
  const succeeded = new Map<SkillName, any>();
  for (const s of run.steps) {
    if (s.status === StepStatus.SUCCEEDED) {
      succeeded.set(s.skillName, s.output);
      outputs[s.skillName] = s.output;
    }
  }

  const ranSkills: SkillName[] = [];
  const skippedSkills: SkillName[] = [];
  let finalVideoUrl: string | undefined;

  for (const skill of skills) {
    // 断点续跑:这一步之前已成功 → 跳过
    if (succeeded.has(skill.name)) {
      skippedSkills.push(skill.name);
      continue;
    }

    // 记录这一步真实的输入(便于调试与回溯)
    const stepInput = {
      runInput: run.input ?? null,
      priorOutputs: { ...outputs },
    };
    const { step } = await startStep({
      runId,
      skillName: skill.name,
      input: stepInput,
    });

    try {
      const ctx: SkillContext = {
        runId,
        userId: run.userId,
        runInput: (run.input ?? {}) as any,
        outputs,
      };
      const result = await skill.run(ctx);

      await completeStep(step.id, result.output, result.meta);
      for (const a of result.artifacts ?? []) {
        await addArtifact({ runId, stepId: step.id, ...a });
      }

      outputs[skill.name] = result.output;
      succeeded.set(skill.name, result.output);
      if (result.finalVideoUrl) finalVideoUrl = result.finalVideoUrl;
      ranSkills.push(skill.name);
    } catch (err) {
      // 失败即停:记录失败,标记 run 失败,中断 pipeline
      await failStep(step.id, err);
      await failRun(runId);
      return {
        runId,
        status: "FAILED",
        ranSkills,
        skippedSkills,
        failedSkill: skill.name,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  await completeRun(runId, finalVideoUrl);
  // 完成后按视频秒数折算计入视频配额(幂等;仅 understand 阶段无视频秒数则跳过)。
  await recordVideoUsage(runId).catch((e) =>
    console.error(`[usage] 视频配额计量失败 run=${runId}:`, e)
  );
  return { runId, status: "SUCCEEDED", ranSkills, skippedSkills };
}
