import { prisma } from "./db.js";
import { createProject, createRun, getRunDetail } from "./repo.js";
import { runPipeline } from "./orchestrator.js";
import { videoGeneration } from "./skills/video-generation.js";

// 只测 Skill4:注入一个示例脚本(避免重跑 LLM),然后跑真实视频生成。
// 注意:合并后分镜脚本由 Skill2(CREATIVE)产出,所以这里塞的是 CREATIVE 步骤。
const SAMPLE_SCRIPT = {
  title: "下午三点的办公室静音魔术",
  aspectRatio: "9:16",
  durationSec: 5,
  scenes: [
    {
      index: 0,
      shotType: "平视特写",
      visual:
        "明亮简洁的办公桌,一只哑光米白色便携榨汁杯,女生指尖轻按杯顶开关,杯中橙子被快速榨成鲜橙汁,暖色阳光从侧面打来",
      cameraMovement: "固定平视,轻微升格",
      voiceover: "30秒,鲜榨一杯",
      bgm: "轻快清新的环境音乐",
    },
  ],
};

async function main() {
  const project = await createProject("Skill4 视频生成测试");
  const run = await createRun(project.id, { product: "便携式电动榨汁杯" });

  // 直接塞一个已成功的 Skill2(CREATIVE)步骤,让编排器能把脚本喂给 Skill4
  await prisma.step.create({
    data: {
      runId: run.id,
      skillName: "CREATIVE",
      status: "SUCCEEDED",
      output: SAMPLE_SCRIPT,
    },
  });

  console.log("提交视频生成任务并轮询(可能要 1-3 分钟)...\n");
  const res = await runPipeline(run.id, [videoGeneration]);
  console.log("\n结果:", res.status, "| 跑了:", res.ranSkills);

  const detail = await getRunDetail(run.id);
  const step = detail!.steps.find((s) => s.skillName === "VIDEO_GENERATION");
  console.log("\n=== Skill4 输出 ===");
  console.log(JSON.stringify(step?.output, null, 2));
  console.log("\nfinalVideoUrl:", detail?.finalVideoUrl);
  console.log("artifacts:", detail?.artifacts.length);

  if (res.status !== "SUCCEEDED") process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("❌ 出错:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
