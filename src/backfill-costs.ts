import "dotenv/config";
import { prisma } from "./db.js";
import { costTextUsd, costVideoUsd, costImageUsd } from "./config/pricing.js";

// 用 config/pricing.ts 的 List Price 回填历史 Step / ImageStep 的 costUsd。
// 幂等:只回填 costUsd 仍为 NULL 的行。文本按 token 精确算;视频按时长(脚本里
// 解析不到则按单段 5s,历史脚本均为单镜 5s);图片按成功成图张数。
// 运行:npx tsx src/backfill-costs.ts        (加 --commit 才写库,默认 dry-run)
const COMMIT = process.argv.includes("--commit");

// 历史视频步骤拿不到 durationSec 时的兜底(历史脚本均为单镜 5s)。
const FALLBACK_VIDEO_SEC = 5;

function videoSecondsFromStep(s: any): number {
  const out = s.output ?? {};
  // 新管线:output.billedSeconds;旧数据:output.durationSec / segments / 脚本
  if (typeof out.billedSeconds === "number") return out.billedSeconds;
  if (typeof out.durationSec === "number") return out.durationSec;
  if (Array.isArray(out.segments) && out.segments.length)
    return out.segments.reduce((a: number, x: any) => a + (Number(x?.durationSec) || 0), 0);
  const scriptScenes = s.input?.priorOutputs?.VIDEO_SCRIPT?.scenes;
  if (Array.isArray(scriptScenes)) {
    const sum = scriptScenes.reduce((a: number, x: any) => a + (Number(x?.durationSec) || 0), 0);
    if (sum > 0) return sum;
  }
  return FALLBACK_VIDEO_SEC;
}

async function run() {
  let textN = 0,
    videoN = 0,
    imageN = 0,
    skipped = 0;
  let totalUsd = 0;

  // ── 视频管线 Step(VIDEO_GENERATION 走视频价,其余走文本价)──
  const steps = await prisma.step.findMany({ where: { costUsd: null, model: { not: null } } });
  for (const s of steps) {
    let cost: number | undefined;
    if (s.skillName === "VIDEO_GENERATION") {
      const out = (s.output ?? {}) as any;
      const tokens = Number(out.billedTokens) || undefined; // 新数据可能带 token 用量
      const secs = videoSecondsFromStep(s as any);
      cost = costVideoUsd(s.model!, { seconds: secs, tokens });
      if (cost != null) videoN++;
    } else {
      cost = costTextUsd(s.model!, s.tokensInput ?? undefined, s.tokensOutput ?? undefined);
      if (cost != null) textN++;
    }
    if (cost == null) {
      skipped++;
      continue;
    }
    totalUsd += cost;
    if (COMMIT) await prisma.step.update({ where: { id: s.id }, data: { costUsd: cost } });
  }

  // ── 图片管线 ImageStep(IMAGE_GENERATION 按成图张数,其余走文本价)──
  const imgSteps = await prisma.imageStep.findMany({ where: { costUsd: null, model: { not: null } } });
  for (const s of imgSteps) {
    let cost: number | undefined;
    if (s.skillName === "IMAGE_GENERATION") {
      const okCount =
        (s.output as any)?.okCount ??
        ((s.output as any)?.images ?? []).filter((i: any) => i?.status === "ok").length;
      cost = costImageUsd(s.model!, okCount);
      if (cost != null) imageN++;
    } else {
      cost = costTextUsd(s.model!, s.tokensInput ?? undefined, s.tokensOutput ?? undefined);
      if (cost != null) textN++;
    }
    if (cost == null) {
      skipped++;
      continue;
    }
    totalUsd += cost;
    if (COMMIT) await prisma.imageStep.update({ where: { id: s.id }, data: { costUsd: cost } });
  }

  console.log(
    `${COMMIT ? "[COMMIT]" : "[DRY-RUN]"} 文本步骤 ${textN} · 视频步骤 ${videoN} · 图片步骤 ${imageN} · 跳过(无价/缺参) ${skipped}`
  );
  console.log(`合计回填成本 ≈ $${totalUsd.toFixed(4)} (≈ ¥${(totalUsd * 7.2).toFixed(2)})`);
  if (!COMMIT) console.log("未写库。确认无误后加 --commit 执行。");
  await prisma.$disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
