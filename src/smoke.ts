import { prisma } from "./db.js";
import {
  createProject,
  createRun,
  markRunRunning,
  startStep,
  completeStep,
  completeRun,
  addArtifact,
  getRunDetail,
} from "./repo.js";
import { SkillName, ArtifactKind } from "@prisma/client";

// 模拟一次完整 pipeline,验证数据层读写全链路。
async function main() {
  console.log("① 建项目 + run");
  const project = await createProject("夏季新品防晒霜广告");
  const run = await createRun(project.id, {
    product: "清爽防晒霜 SPF50+",
    audience: "18-30 都市女性",
    goal: "提升小红书种草转化",
  });
  await markRunRunning(run.id);

  // Skill1 理解商品
  console.log("② Skill1 Product Understanding");
  const s1 = await startStep({
    runId: run.id,
    skillName: SkillName.PRODUCT_UNDERSTANDING,
    input: { product: "清爽防晒霜 SPF50+" },
  });
  await completeStep(
    s1.step.id,
    {
      sellingPoints: ["不油腻", "防水", "成膜快"],
      creativeDirections: ["户外清爽体验", "通勤无负担"],
    },
    { model: "claude-opus-4-8", promptVersion: "v1", tokensInput: 800, tokensOutput: 300, costUsd: 0.012 }
  );

  // Skill2 创意
  console.log("③ Skill2 Creative");
  const s2 = await startStep({
    runId: run.id,
    skillName: SkillName.CREATIVE,
    input: { from: "skill1" },
  });
  await completeStep(s2.step.id, {
    story: "女主清晨通勤,阳光下肌肤清爽透亮",
    visualStyle: "清新日系、高饱和、自然光",
    copy: "一抹清爽,整天无负担",
  });

  // Skill3 脚本
  console.log("④ Skill3 Video Script");
  const s3 = await startStep({
    runId: run.id,
    skillName: SkillName.VIDEO_SCRIPT,
    input: { from: "skill2" },
  });
  await completeStep(s3.step.id, {
    scenes: [
      { index: 0, shot: "特写挤出霜体", duration: 2 },
      { index: 1, shot: "涂抹后阳光下出门", duration: 3 },
    ],
  });

  // Skill4 视频生成(带幂等键,演示防重复)
  console.log("⑤ Skill4 Video Generation (幂等)");
  const idemKey = `run:${run.id}:video`;
  const s4 = await startStep({
    runId: run.id,
    skillName: SkillName.VIDEO_GENERATION,
    input: { from: "skill3" },
    idempotencyKey: idemKey,
  });
  const tosKey = `videos/${run.id}/final.mp4`;
  await completeStep(s4.step.id, { tosKey, durationSec: 5 });
  await addArtifact({
    runId: run.id,
    stepId: s4.step.id,
    kind: ArtifactKind.VIDEO,
    tosKey,
    contentType: "video/mp4",
    sizeBytes: 4_200_000,
  });

  // 再次用同一幂等键发起 → 应复用,不重复生成
  const s4again = await startStep({
    runId: run.id,
    skillName: SkillName.VIDEO_GENERATION,
    idempotencyKey: idemKey,
  });
  console.log("   幂等复用?", s4again.reused, "(应为 true)");

  await completeRun(run.id, `https://tos.example.com/${tosKey}`);

  // 读回全貌
  console.log("⑥ 读回 run 全貌");
  const detail = await getRunDetail(run.id);
  console.log(JSON.stringify(detail, null, 2));

  // 断言
  const ok =
    detail?.status === "SUCCEEDED" &&
    detail.steps.length === 4 &&
    detail.steps.every((s) => s.status === "SUCCEEDED") &&
    detail.artifacts.length === 1 &&
    s4again.reused === true;
  console.log(ok ? "\n✅ 数据层全链路通过" : "\n❌ 校验失败");
  if (!ok) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("❌ 出错:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
