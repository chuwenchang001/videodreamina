// ── 图片广告管线:入队 + worker 侧执行 ────────────────────────────────────────
// 之前图片生成是在 web 进程内以游离 promise 跑的,web 一重启就会把正在跑的任务杀死、
// 留下永远卡 RUNNING 的孤儿 run。改为走 pg-boss 队列(和视频一致):web 只负责建 run +
// 入队,真正的生成在常驻 worker 里跑,web 重启不再影响在途任务。

import type { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { getBoss, IMAGE_QUEUE, type ImageJobData } from "./queue/boss.js";
import { runImageCreativePipeline } from "./skills/image-creative/pipeline.js";
import { recordImageUsage } from "./billing/subscription.js";

type Json = Prisma.InputJsonValue;

// web 侧:建 ImageRun(PENDING)+ 入队,立即返回 runId。
// 不重试(retryLimit 0):图片生成无断点续跑,重试会重复出图/重复计费。
export async function enqueueImagePipeline(args: {
  input: Json;
  userId?: string | null;
}): Promise<string> {
  const run = await prisma.imageRun.create({
    data: { status: "PENDING", stage: "queued", input: args.input as any, userId: args.userId ?? null },
  });

  const boss = await getBoss();
  await boss.send(
    IMAGE_QUEUE,
    { runId: run.id } satisfies ImageJobData,
    { expireInSeconds: 20 * 60, retryLimit: 0 }
  );

  return run.id;
}

// worker 侧:取出 run.input,跑完整条图片管线,各阶段落库;完成后计配额。
// 失败标 FAILED 但不抛(不让 pg-boss 重试,避免重复出图)。
export async function runImageJob(runId: string): Promise<void> {
  const run = await prisma.imageRun.findUnique({ where: { id: runId }, select: { input: true } });
  if (!run) {
    console.error(`[image-job] run 不存在 run=${runId}`);
    return;
  }
  const input = run.input as any;

  try {
    await prisma.imageRun.update({ where: { id: runId }, data: { status: "RUNNING", stage: "running" } }).catch(() => {});

    await runImageCreativePipeline(input, {
      onStage: async (stage) => {
        await prisma.imageRun.update({ where: { id: runId }, data: { stage } }).catch(() => {});
      },
      onStep: async (skill, p) => {
        const meta = (p.meta ?? {}) as any;
        await prisma.imageStep
          .create({
            data: {
              runId,
              skillName: skill,
              status: "SUCCEEDED",
              input: (p.input ?? undefined) as any,
              output: (p.output ?? undefined) as any,
              model: meta.model ?? null,
              promptVersion: meta.promptVersion ?? null,
              tokensInput: meta.tokensInput ?? null,
              tokensOutput: meta.tokensOutput ?? null,
              costUsd: meta.costUsd ?? null,
              finishedAt: new Date(),
            },
          })
          .catch(() => {});
        // 成图落 GeneratedImage 表
        if (skill === "IMAGE_GENERATION") {
          const imgs = ((p.output as any)?.images ?? []) as any[];
          if (imgs.length) {
            await prisma.generatedImage
              .createMany({
                data: imgs.map((im) => ({
                  runId,
                  imageType: im.imageType ?? null,
                  angle: im.angle ?? null,
                  ratio: im.ratio ?? null,
                  modelId: im.modelId ?? null,
                  size: im.size ?? null,
                  status: im.status,
                  imageUrl: im.imageUrl ?? null,
                  sourceUrl: im.sourceUrl ?? null,
                  templateId: im.templateId ?? null,
                  error: im.error ?? null,
                })),
              })
              .catch(() => {});
          }
        }
      },
    });

    await prisma.imageRun.update({
      where: { id: runId },
      data: { status: "SUCCEEDED", stage: "done", finishedAt: new Date() },
    });
    // 完成后按成图张数计入图片配额(幂等,挂到该 imageRun)
    await recordImageUsage(runId).catch((e) =>
      console.error(`[usage] 图片配额计量失败 run=${runId}:`, e)
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[image-job] 失败 run=${runId}:`, msg);
    await prisma.imageRun
      .update({ where: { id: runId }, data: { status: "FAILED", error: msg, finishedAt: new Date() } })
      .catch(() => {});
    // 不抛:避免 pg-boss 重试导致重复出图/重复计费
  }
}
