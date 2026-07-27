// 最近一个视频生成 Run 的模型 / token 用量明细。
import "dotenv/config";
import { prisma } from "./db.js";

async function main() {
  // 最近一个 Run(视频线;ImageRun 是图片线,不在此)
  const run = await prisma.run.findFirst({
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { email: true } },
      steps: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!run) {
    console.log("没有任何视频 Run。");
    return prisma.$disconnect();
  }

  console.log("=== 最近视频 Run ===");
  console.log("runId   :", run.id);
  console.log("用户    :", run.user?.email ?? run.userId ?? "(匿名)");
  console.log("状态    :", run.status);
  console.log("创建    :", run.createdAt.toISOString());
  console.log("步骤数  :", run.steps.length);
  console.log();

  console.log("=== 各步骤(Step)模型与 token ===");
  let tin = 0, tout = 0;
  const cost = { v: 0 };
  for (const s of run.steps) {
    const ti = s.tokensInput ?? 0;
    const to = s.tokensOutput ?? 0;
    tin += ti; tout += to;
    if (s.costUsd) cost.v += Number(s.costUsd);
    console.log(
      [
        s.skillName.padEnd(18),
        s.status.padEnd(10),
        `model=${s.model ?? "—"}`.padEnd(34),
        `in=${s.tokensInput ?? "—"}`.padEnd(12),
        `out=${s.tokensOutput ?? "—"}`.padEnd(12),
        `cost=${s.costUsd ? "$" + s.costUsd.toString() : "—"}`,
        s.latencyMs != null ? `${s.latencyMs}ms` : "",
      ].join("  ")
    );
  }

  console.log();
  console.log("=== 合计 ===");
  console.log(`tokensInput  : ${tin}`);
  console.log(`tokensOutput : ${tout}`);
  console.log(`tokens 总计  : ${tin + tout}`);
  console.log(`costUsd 合计 : ${cost.v ? "$" + cost.v.toFixed(6) : "(未记录)"}`);

  // 用到的模型去重
  const models = [...new Set(run.steps.map((s) => s.model).filter(Boolean))];
  console.log(`用到的模型   : ${models.length ? models.join(", ") : "(未记录 model 字段)"}`);

  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
