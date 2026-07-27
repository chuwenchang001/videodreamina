import { prisma } from "./db.js";
import { createProject, createRun, getRunDetail } from "./repo.js";
import { runPipeline } from "./orchestrator.js";
import { DEFAULT_PIPELINE } from "./skills/index.js";
import { SkillName } from "@prisma/client";
import type { Skill } from "./skills/types.js";

async function main() {
  // ───────────────────────────────────────────────
  // 场景 A:正常跑完整 pipeline
  // ───────────────────────────────────────────────
  console.log("=== 场景 A:完整跑通 ===");
  const projA = await createProject("场景A 完整流程");
  const runA = await createRun(projA.id, { product: "便携榨汁杯", audience: "健身人群" });

  const resA = await runPipeline(runA.id);
  console.log("结果:", resA.status, "| 跑了:", resA.ranSkills, "| 跳过:", resA.skippedSkills);
  const okA = resA.status === "SUCCEEDED" && resA.ranSkills.length === 3;
  console.log(okA ? "✅ A 通过\n" : "❌ A 失败\n");

  // ───────────────────────────────────────────────
  // 场景 B:Skill2(脚本)第一次失败 → 重跑自动续跑
  // ───────────────────────────────────────────────
  console.log("=== 场景 B:失败 + 断点续跑 ===");
  const projB = await createProject("场景B 断点续跑");
  const runB = await createRun(projB.id, { product: "智能台灯", audience: "学生党" });

  // 构造一个"必然失败"的 Skill2(CREATIVE)版本,替换进 pipeline
  const failingScript: Skill = {
    name: SkillName.CREATIVE,
    async run() {
      throw new Error("模拟 Skill2 调用失败(如模型超时)");
    },
  };
  const pipelineThatFails = DEFAULT_PIPELINE.map((s) =>
    s.name === SkillName.CREATIVE ? failingScript : s
  );

  const resB1 = await runPipeline(runB.id, pipelineThatFails);
  console.log("第一次:", resB1.status, "| 跑了:", resB1.ranSkills, "| 失败于:", resB1.failedSkill);
  const okB1 =
    resB1.status === "FAILED" &&
    resB1.failedSkill === SkillName.CREATIVE &&
    resB1.ranSkills.length === 1;
  console.log(okB1 ? "  ✅ 如期失败(Skill1 已成功落库)" : "  ❌ B1 不符预期");

  // 用正常 pipeline 重跑同一个 run:应跳过已成功的 Skill1,只跑 Skill2/3
  const resB2 = await runPipeline(runB.id); // DEFAULT_PIPELINE(正常的 Skill2)
  console.log("重跑:", resB2.status, "| 跑了:", resB2.ranSkills, "| 跳过:", resB2.skippedSkills);
  const okB2 =
    resB2.status === "SUCCEEDED" &&
    resB2.skippedSkills.length === 1 &&
    resB2.ranSkills.length === 2 &&
    resB2.ranSkills.includes(SkillName.CREATIVE) &&
    resB2.ranSkills.includes(SkillName.VIDEO_GENERATION);
  console.log(okB2 ? "  ✅ 断点续跑成功(只补跑 Skill2/3)\n" : "  ❌ B2 不符预期\n");

  // 看一眼 runB 最终落库情况:会有一条 FAILED 的 Skill3 + 一条 SUCCEEDED 的 Skill3(保留重试历史)
  const detailB = await getRunDetail(runB.id);
  console.log("runB 步骤历史:");
  for (const s of detailB!.steps) {
    console.log(`  - ${s.skillName.padEnd(22)} ${s.status}`);
  }

  const allOk = okA && okB1 && okB2;
  console.log(allOk ? "\n✅ 编排骨架全部通过" : "\n❌ 有用例失败");
  if (!allOk) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("❌ 出错:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
