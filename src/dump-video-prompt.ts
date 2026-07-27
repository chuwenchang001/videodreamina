// dump 最近一个 run 的视频生成实际 prompt。
// 优先看 VIDEO_GENERATION step 是否存了 prompt;没存就用 CREATIVE 脚本 + run.input 重建。
import "dotenv/config";
import { prisma } from "./db.js";
import { planSegments, extractRefImages } from "./skills/video-generation.js";
import { getLanguage, normalizeDuration } from "./skills/languages.js";

// buildSegmentPrompt 未导出,这里照搬其逻辑用于重建(与 skill 内保持一致)。
const REF_URL_RE = /@(https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&'*+;=%]+)/g;
const stripRefMarkers = (text: string) => text.replace(REF_URL_RE, "(产品参考图)");
function buildSegmentPrompt(script: any, plan: any, langSpeak: string): string {
  const visual = plan.scenes
    .map((s: any, i: number) => `镜头${i + 1}(${s.shotType ?? ""}):${stripRefMarkers(s.visual ?? "")}`)
    .join(" ");
  const head = plan.index === 0 ? script?.title ?? "" : "延续上一段画面,继续";
  const body = [head, visual].filter(Boolean).join("。").slice(0, 600);
  const lines = plan.scenes.map((s: any) => `${s?.voiceover ?? ""}`.trim()).filter(Boolean);
  const speech = lines.length ? `。台词(用${langSpeak}说出):${lines.join(" / ")}` : "";
  const langDirective = `。本片所有人物对白、口播与配音必须使用${langSpeak}发音,不要出现其它语言;全片不要出现任何字幕、文字或硬字幕(no subtitles, no captions, no on-screen text)`;
  return (body + speech + langDirective).slice(0, 900) || "一支商品广告短视频";
}

async function main() {
  const run = await prisma.run.findFirst({
    orderBy: { createdAt: "desc" },
    include: { steps: { orderBy: { createdAt: "asc" } } },
  });
  if (!run) { console.log("无 run"); return prisma.$disconnect(); }

  console.log("runId:", run.id, "| 创建:", run.createdAt.toISOString());

  const vstep = run.steps.find((s) => s.skillName === "VIDEO_GENERATION");
  const cstep = run.steps.find((s) => s.skillName === "CREATIVE");

  // 1) 看 VIDEO_GENERATION step 里有没有直接存 prompt
  const vin = (vstep?.input ?? {}) as any;
  const vout = (vstep?.output ?? {}) as any;
  const storedPrompt =
    vin.prompt ?? vin.prompts ?? vout.prompt ?? vout.prompts ??
    (Array.isArray(vout.segments) ? vout.segments.map((s: any) => s.prompt).filter(Boolean) : null);
  console.log("\n=== VIDEO_GENERATION.input keys ===", Object.keys(vin));
  console.log("=== VIDEO_GENERATION.output keys ===", Object.keys(vout));
  if (storedPrompt && (Array.isArray(storedPrompt) ? storedPrompt.length : true)) {
    console.log("\n>>> step 里存了 prompt,直接 dump:");
    console.log(JSON.stringify(storedPrompt, null, 2));
  } else {
    console.log("\n>>> step 未持久化 prompt,用 CREATIVE 脚本 + run.input 重建:");
  }

  // 2) 重建(无论是否存过,都打印重建版以便核对)
  const script = (cstep?.output ?? {}) as any;
  const runInput = (run.input ?? {}) as any;
  const language = getLanguage(typeof runInput.language === "string" ? runInput.language : script?.language);
  const duration = normalizeDuration(runInput.duration);
  const plans = planSegments(script, duration);

  console.log(`\n语种=${language.label}(${language.speak}) | 总时长=${duration}s | 分${plans.length}段 | 画幅=${script?.aspectRatio ?? "9:16"}`);
  for (const plan of plans) {
    const prompt = buildSegmentPrompt(script, plan, language.speak);
    const refs = extractRefImages(plan.scenes);
    const durFlag = (vout.segments?.[plan.index]?.durationSec) ?? plan.durationSec;
    console.log(`\n────────── 段 ${plan.index}  (durationSec=${durFlag}) ──────────`);
    if (refs.length) console.log(`[产品参考图 ${refs.length} 张]`, refs.join(" , "));
    console.log("API text 字段(prompt + flags):");
    console.log(`${prompt} --ratio ${script?.aspectRatio ?? "9:16"} --duration ${durFlag}`);
  }

  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
