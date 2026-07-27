import "dotenv/config";
import type PgBoss from "pg-boss";
import {
  getBoss,
  stopBoss,
  PIPELINE_QUEUE,
  IMAGE_QUEUE,
  SETTLEMENT_QUEUE,
  type PipelineJobData,
  type PipelineStage,
  type ImageJobData,
} from "./queue/boss.js";
import { runPipeline } from "./orchestrator.js";
import { runImageJob } from "./image-jobs.js";
import { runDailySettlement } from "./partner/settlement.js";
import {
  DEFAULT_PIPELINE,
  productUnderstanding,
  creative,
  videoGeneration,
  subtitleBurn,
} from "./skills/index.js";
import type { Skill } from "./skills/types.js";
import { prisma } from "./db.js";

// 阶段 → 要跑的 Skill 列表。produce 阶段依赖断点续跑跳过已成功的 Skill1。
function skillsForStage(stage?: PipelineStage): Skill[] {
  if (stage === "understand") return [productUnderstanding];
  if (stage === "produce") return [creative, videoGeneration, subtitleBurn];
  return DEFAULT_PIPELINE; // full / 缺省
}

// 长驻 worker:从队列取 run,跑完整 pipeline(含数分钟的视频生成)。
// 这是"后台"侧——阻塞的是 worker,不是用户的 HTTP 请求。
// 并发度:同时处理多少条 run。视频生成是 I/O 密集(大部分时间在轮询远端任务),
// 故多开几个 worker 即可让多条广告并行推进,而非排队等前一条出片。
// pg-boss v10 取消了 teamSize:并发通过注册多个 worker 实现,每个独立轮询、
// 行级锁(SKIP LOCKED)保证同一 job 不被重复领取。
const WORKER_CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY ?? 3));

async function main() {
  const boss = await getBoss();
  console.log(
    `[worker] 启动,监听队列: ${PIPELINE_QUEUE} / ${IMAGE_QUEUE}(并发 ${WORKER_CONCURRENCY})`
  );

  // 视频管线
  const videoHandler = async (jobs: PgBoss.Job<PipelineJobData>[]) => {
    // pg-boss v10:handler 收到的是 job 数组
    for (const job of jobs) {
      const { runId, stage } = job.data;
      console.log(`[worker] ▶ 视频 run=${runId} stage=${stage ?? "full"}`);
      const res = await runPipeline(runId, skillsForStage(stage));
      console.log(`[worker] ■ 视频 run=${runId} (${stage ?? "full"}) -> ${res.status}`);
      // 注意:runPipeline 内部已捕获失败并 failRun,这里正常返回即视为 job 完成。
    }
  };

  // 图片管线
  const imageHandler = async (jobs: PgBoss.Job<ImageJobData>[]) => {
    for (const job of jobs) {
      const { runId } = job.data;
      console.log(`[worker] ▶ 图片 run=${runId}`);
      await runImageJob(runId); // 内部已捕获失败并标 FAILED,不抛
      console.log(`[worker] ■ 图片 run=${runId} 完成`);
    }
  };

  // 注册多个并发 worker;每个独立轮询,空闲的那个会领走新提交的 run。
  for (let i = 0; i < WORKER_CONCURRENCY; i++) {
    await boss.work<PipelineJobData>(
      PIPELINE_QUEUE,
      { batchSize: 1, pollingIntervalSeconds: 2 },
      videoHandler
    );
    await boss.work<ImageJobData>(
      IMAGE_QUEUE,
      { batchSize: 1, pollingIntervalSeconds: 2 },
      imageHandler
    );
  }

  // 分销佣金每日结算:cron 定时(UTC 02:00)触发一次,单 worker 处理即可。
  await boss.work(SETTLEMENT_QUEUE, { batchSize: 1, pollingIntervalSeconds: 30 }, async () => {
    console.log("[worker] ▶ 每日结算");
    const r = await runDailySettlement();
    console.log(`[worker] ■ 每日结算 -> ${r.created} 批次 / ${(r.totalMinor / 100).toFixed(2)}`);
  });
  // 注册/更新定时(幂等:按 queue 名 upsert);UTC 每天 02:00
  await boss.schedule(SETTLEMENT_QUEUE, "0 2 * * *", {}, { tz: "UTC" });
  console.log("[worker] 已注册每日结算 cron(UTC 02:00)");
}

async function shutdown() {
  console.log("\n[worker] 关闭中...");
  await stopBoss();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

main().catch((e) => {
  console.error("[worker] 启动失败:", e);
  process.exit(1);
});
