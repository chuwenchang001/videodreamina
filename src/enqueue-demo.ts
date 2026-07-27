import "dotenv/config";
import { enqueuePipeline } from "./pipeline-jobs.js";
import { getRunDetail } from "./repo.js";
import { stopBoss } from "./queue/boss.js";
import { prisma } from "./db.js";

// 演示异步:入队"立即"返回 runId(不阻塞),随后轮询数据库看状态推进。
// 真实场景里:enqueue 在 HTTP handler 里做、轮询在前端做。
async function main() {
  const t0 = Date.now();

  const runId = await enqueuePipeline({
    title: "异步全链路测试:便携榨汁杯",
    input: {
      product: "便携式电动榨汁杯",
      features: ["USB 充电", "300ml", "30 秒出汁", "可水洗"],
      price: "129 元",
      scenario: "健身房 / 办公室 / 出差",
    },
  });

  console.log(
    `[+${Date.now() - t0}ms] ✅ 入队完成,立即返回 runId=${runId}(没有阻塞等待 pipeline)\n`
  );

  // 轮询状态(模拟前端 GET /runs/:id)
  let last = "";
  for (;;) {
    const d = await getRunDetail(runId);
    if (!d) break;
    const steps = d.steps
      .map((s) => `${s.skillName.replace(/_/g, "").slice(0, 8)}:${s.status}`)
      .join("  ");
    const line = `run=${d.status} | ${steps}`;
    if (line !== last) {
      console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${line}`);
      last = line;
    }
    if (d.status === "SUCCEEDED" || d.status === "FAILED") {
      console.log("\nfinalVideoUrl:", d.finalVideoUrl?.slice(0, 90));
      const vg = d.steps.find((s) => s.skillName === "VIDEO_GENERATION");
      console.log("视频是否已转存 TOS(persisted):", (vg?.output as any)?.persisted);
      break;
    }
    if (Date.now() - t0 > 12 * 60 * 1000) {
      console.log("轮询超时");
      break;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

main()
  .catch((e) => console.error("❌", e))
  .finally(async () => {
    await stopBoss();
    await prisma.$disconnect();
  });
