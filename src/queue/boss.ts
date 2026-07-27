import "dotenv/config";
import PgBoss from "pg-boss";

// pg-boss 用你现有的 Postgres 做任务队列(会自建一个 pgboss schema)。
// 无需 Redis 等额外基建。

export const PIPELINE_QUEUE = "run-pipeline";
// 图片广告管线队列(与视频分开)。图片不分阶段,一条 job 跑完整条。
export const IMAGE_QUEUE = "run-image-pipeline";
// 分销佣金每日结算队列(由 pg-boss cron 定时触发)。
export const SETTLEMENT_QUEUE = "daily-settlement";

export interface ImageJobData {
  runId: string;
}

// 分阶段执行,支撑前端"先 Skill1 → 用户编辑 → 再 Skill2+3"的交互:
//  understand = 只跑 Skill1;produce = 跑 Skill2+3(断点续跑会跳过已成功的 Skill1);full = 整条。
export type PipelineStage = "understand" | "produce" | "full";

export interface PipelineJobData {
  runId: string;
  stage?: PipelineStage; // 缺省视为 full(向后兼容)
}

let _boss: PgBoss | null = null;

export async function getBoss(): Promise<PgBoss> {
  if (_boss) return _boss;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("缺少 DATABASE_URL");

  const boss = new PgBoss(url);
  boss.on("error", (e) => console.error("[pg-boss error]", e));
  await boss.start();

  // 队列需先创建(v10);已存在则忽略
  try {
    await boss.createQueue(PIPELINE_QUEUE);
  } catch {
    /* 已存在 */
  }
  try {
    await boss.createQueue(IMAGE_QUEUE);
  } catch {
    /* 已存在 */
  }
  try {
    await boss.createQueue(SETTLEMENT_QUEUE);
  } catch {
    /* 已存在 */
  }

  _boss = boss;
  return boss;
}

export async function stopBoss(): Promise<void> {
  if (_boss) {
    await _boss.stop({ graceful: true });
    _boss = null;
  }
}
