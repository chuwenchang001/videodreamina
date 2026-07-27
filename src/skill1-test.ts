import { prisma } from "./db.js";
import { createProject, createRun, getRunDetail } from "./repo.js";
import { runPipeline } from "./orchestrator.js";
import { productUnderstanding } from "./skills/index.js";

// 只跑 Skill1(真实 GPT),验证商品理解 + 落库 + token/成本回填。
async function main() {
  const project = await createProject("Skill1 真实调用测试");
  const run = await createRun(project.id, {
    product: "便携式电动榨汁杯",
    features: ["USB 充电", "300ml", "30 秒出汁", "可水洗"],
    price: "129 元",
    scenario: "健身房 / 办公室 / 出差",
    platform: "douyin", // 投放平台(见 taxonomy.PLATFORMS)
    videoType: "spoken_grass", // 视频类型(见 taxonomy.VIDEO_TYPES)
  });

  console.log("调用 GPT 理解商品中...\n");
  const res = await runPipeline(run.id, [productUnderstanding]);
  console.log("pipeline 结果:", res.status, "| 跑了:", res.ranSkills, "\n");

  const detail = await getRunDetail(run.id);
  const step = detail!.steps.find((s) => s.skillName === "PRODUCT_UNDERSTANDING");
  console.log("=== Skill1 结构化输出 ===");
  console.log(JSON.stringify(step?.output, null, 2));
  console.log("\n=== 可观测信息 ===");
  console.log({
    model: step?.model,
    promptVersion: step?.promptVersion,
    tokensInput: step?.tokensInput,
    tokensOutput: step?.tokensOutput,
    costUsd: step?.costUsd?.toString(),
    latencyMs: step?.latencyMs,
  });

  if (res.status !== "SUCCEEDED") process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("❌ 出错:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
