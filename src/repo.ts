import { prisma } from "./db.js";
import {
  Prisma,
  RunStatus,
  StepStatus,
  SkillName,
  ArtifactKind,
} from "@prisma/client";

// 这一层是应用与数据库之间唯一的入口:Skill 编排只调这些函数,
// 不直接碰 prisma。好处:状态机、计时、成本记录集中在一处,不散落各处。

type Json = Prisma.InputJsonValue;

// ── Project ────────────────────────────────────────────

export function createProject(title: string) {
  return prisma.project.create({ data: { title } });
}

// ── Run(一次完整 pipeline)────────────────────────────

export function createRun(projectId: string, input?: Json, userId?: string | null) {
  return prisma.run.create({
    data: { projectId, input, status: RunStatus.PENDING, userId: userId ?? null },
  });
}

export function markRunRunning(runId: string) {
  return prisma.run.update({
    where: { id: runId },
    data: { status: RunStatus.RUNNING },
  });
}

export function completeRun(runId: string, finalVideoUrl?: string) {
  return prisma.run.update({
    where: { id: runId },
    data: { status: RunStatus.SUCCEEDED, finalVideoUrl },
  });
}

// 删除某个 run(级联删除其 steps/artifacts,见 schema onDelete: Cascade)。供历史记录删除按钮用。
export function deleteRun(runId: string) {
  return prisma.run.delete({ where: { id: runId } });
}

// 仅当 run 属于该用户时删除;返回是否删掉(用于历史记录删除的越权防护)。
export async function deleteRunOwned(runId: string, userId: string): Promise<boolean> {
  const res = await prisma.run.deleteMany({ where: { id: runId, userId } });
  return res.count > 0;
}

export function failRun(runId: string) {
  return prisma.run.update({
    where: { id: runId },
    data: { status: RunStatus.FAILED },
  });
}

// ── Step(单个 Skill 调用)──────────────────────────────

/**
 * 开始一个 Skill 步骤:幂等保护 + 计时起点。
 * 若传了 idempotencyKey 且已有成功记录,直接返回旧记录(不重复烧钱)。
 */
export async function startStep(args: {
  runId: string;
  skillName: SkillName;
  input?: Json;
  idempotencyKey?: string;
}) {
  if (args.idempotencyKey) {
    const existing = await prisma.step.findUnique({
      where: { idempotencyKey: args.idempotencyKey },
    });
    if (existing && existing.status === StepStatus.SUCCEEDED) {
      return { step: existing, reused: true as const };
    }
  }
  const step = await prisma.step.create({
    data: {
      runId: args.runId,
      skillName: args.skillName,
      input: args.input,
      idempotencyKey: args.idempotencyKey,
      status: StepStatus.RUNNING,
      startedAt: new Date(),
    },
  });
  return { step, reused: false as const };
}

/** Skill 成功:写结果 + 成本/模型/token,并按 startedAt 计算耗时 */
export async function completeStep(
  stepId: string,
  output: Json,
  meta?: {
    model?: string;
    promptVersion?: string;
    tokensInput?: number;
    tokensOutput?: number;
    costUsd?: number;
  }
) {
  const finishedAt = new Date();
  const cur = await prisma.step.findUniqueOrThrow({ where: { id: stepId } });
  const latencyMs = cur.startedAt
    ? finishedAt.getTime() - cur.startedAt.getTime()
    : null;
  return prisma.step.update({
    where: { id: stepId },
    data: {
      status: StepStatus.SUCCEEDED,
      output,
      finishedAt,
      latencyMs,
      model: meta?.model,
      promptVersion: meta?.promptVersion,
      tokensInput: meta?.tokensInput,
      tokensOutput: meta?.tokensOutput,
      costUsd: meta?.costUsd,
    },
  });
}

/** Skill 失败:记录错误,便于排查与重试 */
export function failStep(stepId: string, error: unknown) {
  const payload: Json =
    error instanceof Error
      ? { message: error.message, stack: error.stack ?? null }
      : { message: String(error) };
  return prisma.step.update({
    where: { id: stepId },
    data: { status: StepStatus.FAILED, error: payload, finishedAt: new Date() },
  });
}

// ── Artifact(对象存储产物,只存 key)──────────────────

export function addArtifact(args: {
  runId: string;
  stepId?: string;
  kind: ArtifactKind;
  tosKey: string;
  contentType?: string;
  sizeBytes?: number;
}) {
  return prisma.artifact.create({ data: args });
}

// ── 读取 ────────────────────────────────────────────────

/** 读出一个 run 的全貌:所有 step(按时间)+ 所有产物。给前端/调试用。 */
export function getRunDetail(runId: string) {
  return prisma.run.findUnique({
    where: { id: runId },
    include: {
      steps: { orderBy: { createdAt: "asc" }, include: { artifacts: true } },
      artifacts: true,
    },
  });
}

/**
 * 历史记录列表:最近的若干次生成,带投放平台/视频类型(来自 input)、创意方向
 * (来自最近一条成功的 Skill1 recommendedDirection)、成片 URL 与状态。给 /videos 历史视图用。
 */
export async function listRuns(limit = 50, userId?: string) {
  const runs = await prisma.run.findMany({
    where: userId ? { userId } : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      steps: {
        where: {
          skillName: SkillName.PRODUCT_UNDERSTANDING,
          status: StepStatus.SUCCEEDED,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { output: true },
      },
    },
  });
  return runs.map((r) => {
    const input = (r.input ?? {}) as any;
    const pu = (r.steps[0]?.output ?? null) as any;
    return {
      id: r.id,
      status: r.status,
      createdAt: r.createdAt,
      product: typeof input.product === "string" ? input.product : "",
      platform: typeof input.platform === "string" ? input.platform : null,
      videoType: typeof input.videoType === "string" ? input.videoType : null,
      language: typeof input.language === "string" ? input.language : null,
      duration: typeof input.duration === "number" ? input.duration : null,
      finalVideoUrl: r.finalVideoUrl ?? null,
      // 产品理解(供历史卡片展示)
      productSummary: pu?.productSummary ?? null,
      categoryLabel: pu?.classification?.categoryLabel ?? null,
      sellingPoints: Array.isArray(pu?.sellingPoints) ? pu.sellingPoints : [],
      targetAudience: Array.isArray(pu?.targetAudience) ? pu.targetAudience : [],
      // 创意方向(完整 recommendedDirection:title/angle/whyBest/executionHints)
      recommendedDirection: pu?.recommendedDirection ?? null,
    };
  });
}

/**
 * 取某 run 最近一条成功的 Skill1(商品理解)输出。前端用它展示可编辑的创意方向。
 */
export async function getProductUnderstanding(runId: string) {
  const step = await prisma.step.findFirst({
    where: {
      runId,
      skillName: SkillName.PRODUCT_UNDERSTANDING,
      status: StepStatus.SUCCEEDED,
    },
    orderBy: { createdAt: "desc" },
  });
  return step?.output ?? null;
}

/**
 * 用用户编辑后的内容覆盖 Skill1 输出,供下游 Skill2 消费。
 * 直接改最近一条成功的 PRODUCT_UNDERSTANDING step 的 output。
 */
export async function overrideProductUnderstanding(runId: string, output: Json) {
  const step = await prisma.step.findFirst({
    where: {
      runId,
      skillName: SkillName.PRODUCT_UNDERSTANDING,
      status: StepStatus.SUCCEEDED,
    },
    orderBy: { createdAt: "desc" },
  });
  if (!step) throw new Error("找不到可覆盖的 Skill1 步骤(可能尚未生成完成)");
  return prisma.step.update({ where: { id: step.id }, data: { output } });
}
