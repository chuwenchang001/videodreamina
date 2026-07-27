import { createProject, createRun } from "./repo.js";
import { getBoss, PIPELINE_QUEUE, type PipelineJobData } from "./queue/boss.js";
import type { Prisma } from "@prisma/client";

type Json = Prisma.InputJsonValue;

// 对外的"提交一次广告视频生成"入口:
// 建 project + run(PENDING)→ 入队 → 立即返回 runId。
// 调用方(HTTP API)拿到 runId 后立刻响应,不阻塞等待 pipeline 跑完。
export async function enqueuePipeline(args: {
  title: string;
  input: Json;
  userId?: string | null;
}): Promise<string> {
  const project = await createProject(args.title);
  const run = await createRun(project.id, args.input, args.userId); // status = PENDING

  const boss = await getBoss();
  await boss.send(
    PIPELINE_QUEUE,
    { runId: run.id, stage: "full" } satisfies PipelineJobData,
    { expireInSeconds: 30 * 60, retryLimit: 1, retryDelay: 10 }
  );

  return run.id;
}

// 阶段一:建 run + 只入队 Skill1(商品理解 + 创意方向决策),供前端展示/编辑。
export async function enqueueUnderstand(args: {
  title: string;
  input: Json;
  userId?: string | null;
}): Promise<string> {
  const project = await createProject(args.title);
  const run = await createRun(project.id, args.input, args.userId);

  const boss = await getBoss();
  await boss.send(
    PIPELINE_QUEUE,
    { runId: run.id, stage: "understand" } satisfies PipelineJobData,
    { expireInSeconds: 5 * 60, retryLimit: 1, retryDelay: 10 }
  );

  return run.id;
}

// 阶段二:用户确认/编辑创意方向后,入队 Skill2+Skill3(生成脚本→视频→拼接)。
// orchestrator 会跳过已成功的 Skill1,直接用其(可能被编辑覆盖的)输出。
export async function enqueueProduce(runId: string): Promise<void> {
  const boss = await getBoss();
  await boss.send(
    PIPELINE_QUEUE,
    { runId, stage: "produce" } satisfies PipelineJobData,
    { expireInSeconds: 30 * 60, retryLimit: 1, retryDelay: 10 }
  );
}
