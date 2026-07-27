import { prisma } from "./db.js";
import { createProject, createRun, getRunDetail } from "./repo.js";
import { runPipeline } from "./orchestrator.js";

// 跑完整 pipeline:真实 Skill1→2→3(LLM)+ 桩 Skill4。
async function main() {
  const project = await createProject("全链路测试:便携榨汁杯");
  const run = await createRun(project.id, {
    product: "便携式电动榨汁杯",
    features: ["USB 充电", "300ml", "30 秒出汁", "可水洗"],
    price: "129 元",
    scenario: "健身房 / 办公室 / 出差",
    platform: "douyin",
    videoType: "spoken_grass",
  });

  console.log("跑 pipeline(Skill1→2 真实 LLM + Skill3 视频生成)...\n");
  const res = await runPipeline(run.id);
  console.log("结果:", res.status, "| 跑了:", res.ranSkills, "\n");

  const detail = await getRunDetail(run.id);
  for (const s of detail!.steps) {
    console.log(`\n========== ${s.skillName}  [${s.status}]  ${s.latencyMs}ms  in:${s.tokensInput ?? "-"} out:${s.tokensOutput ?? "-"} ==========`);
    console.log(JSON.stringify(s.output, null, 2));
  }

  const ok = res.status === "SUCCEEDED" && res.ranSkills.length === 3;
  console.log(ok ? "\n✅ 全链路通过" : "\n❌ 未通过");
  if (!ok) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("❌ 出错:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
