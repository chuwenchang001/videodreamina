import { SkillName, ArtifactKind } from "@prisma/client";
import type { Skill } from "./types.js";
import { generateVideo, VIDEO_MODEL } from "../llm/video.js";
import { costVideoUsd } from "../config/pricing.js";
import { stitchVideos } from "../llm/stitch.js";
import {
  isTosConfigured,
  uploadFromUrl,
  ensureVideoSafeImageUrl,
} from "../storage/tos.js";
import { getLanguage, normalizeDuration, normalizeAspectRatio } from "./languages.js";
import { resolveByomCredential } from "../billing/byom.js";

const PROMPT_VERSION = "video-v3";

// 生成分辨率(480p / 720p / 1080p)。以 --resolution flag 传给 Seedance;
// 不传则走模型默认(1080p)。env VIDEO_RESOLUTION 可覆盖,默认 720p。
const VIDEO_RESOLUTION = process.env.VIDEO_RESOLUTION ?? "720p";

// 超过该时长(秒)就拆成两段生成,第二段在第一段视频上 extension(续写)。
const SPLIT_THRESHOLD_SEC = 15;

// seedance 单任务可生成的时长档位(秒)。每段时长会被夹取到最接近的可生成档。
// 模型单任务最长 15s,故 15s 时长可一次性单段生成;30s 拆两段、每段 15s。
const GENERATABLE_DURATIONS = [5, 10, 15];

// 夹取到模型可生成的档位:取 ≤ requested 的最大档;都不满足则取最小档。
export function pickGeneratableDuration(requested?: number): number {
  if (!requested || requested <= 0) return GENERATABLE_DURATIONS[0];
  const fit = GENERATABLE_DURATIONS.filter((d) => d <= requested);
  return fit.length ? Math.max(...fit) : Math.min(...GENERATABLE_DURATIONS);
}

interface SegmentPlan {
  index: number;
  scenes: any[];
  durationSec: number; // 实际提交生成的时长(已夹取到可生成档)
}

const sceneDur = (s: any) => (typeof s?.durationSec === "number" ? s.durationSec : 0);
const sumDur = (scenes: any[]) => scenes.reduce((a, s) => a + sceneDur(s), 0);

// 从分镜 visual 里解析 @<url> 产品参考图标记(Skill2 在产品展示镜写入)。
// 仅匹配 URL 合法的 ASCII 字符:模型常把 @URL 紧跟中文(无空格)写在一起
// (如 "@http://...bmp,单指..."),若用 [^\s)]+ 会把中文一并吞进 URL,
// 导致 Ark 取图报 InvalidParameter "resource not found"。
const REF_URL_RE = /@(https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&'*+;=%]+)/g;
export function extractRefImages(scenes: any[]): string[] {
  const set = new Set<string>();
  for (const s of scenes) {
    const text = `${s?.visual ?? ""}`;
    for (const m of text.matchAll(REF_URL_RE)) set.add(m[1]);
  }
  return [...set];
}
// 提示词里去掉裸 URL,换成可读占位(真实图片以 reference_image 形式单独附加)。
const stripRefMarkers = (text: string) => text.replace(REF_URL_RE, "(产品参考图)");

// 规划分段:总时长 ≤ 阈值 → 单段;> 阈值 → 前 15s 一段 + 剩余一段。
// 拆分按 scenes 累计时长:累计到 ≥15s 之前的镜头归第一段,其余归第二段。
// totalOverride:用户在表单选定的时长(15/30),优先于脚本里的 durationSec,
// 保证「15s 单段、30s 两段」的分段行为完全由用户选择决定。
export function planSegments(script: any, totalOverride?: number): SegmentPlan[] {
  const scenes: any[] = Array.isArray(script?.scenes) ? script.scenes : [];
  const total =
    typeof totalOverride === "number" && totalOverride > 0
      ? totalOverride
      : typeof script?.durationSec === "number" && script.durationSec > 0
      ? script.durationSec
      : sumDur(scenes);

  if (total <= SPLIT_THRESHOLD_SEC || scenes.length < 2) {
    return [{ index: 0, scenes, durationSec: pickGeneratableDuration(total) }];
  }

  const seg1: any[] = [];
  const seg2: any[] = [];
  let acc = 0;
  for (const s of scenes) {
    // 累计未达 15s 且第二段尚未开始 → 继续填第一段(跨越 15s 的那镜归第一段)
    if (acc < SPLIT_THRESHOLD_SEC && seg2.length === 0) {
      seg1.push(s);
      acc += sceneDur(s);
    } else {
      seg2.push(s);
    }
  }
  // 边界兜底:若全部落进第一段(如各镜时长很短),把最后一镜挪到第二段
  if (seg2.length === 0 && seg1.length > 1) seg2.push(seg1.pop());

  // 两段平分总时长(30s → 每段 15s),按可生成档夹取,保证成片总时长贴近所选时长。
  const perSeg = pickGeneratableDuration(total / 2);
  return [
    { index: 0, scenes: seg1, durationSec: perSeg },
    { index: 1, scenes: seg2, durationSec: perSeg },
  ];
}

// 把某一段的分镜浓缩成一个代表性提示词。第二段提示加"延续上一段"以保证续写连贯。
// langSpeak:配音语言措辞(如"英语")。本段的台词(voiceover)与语言指令一并注入,
// 让视频模型生成的人物口型/配音使用目标语种(不生成屏幕字幕)。
function buildSegmentPrompt(script: any, plan: SegmentPlan, langSpeak: string): string {
  const visual = plan.scenes
    .map((s, i) => `镜头${i + 1}(${s.shotType ?? ""}):${stripRefMarkers(s.visual ?? "")}`)
    .join(" ");
  const head = plan.index === 0 ? script?.title ?? "" : "延续上一段画面,继续";
  const body = [head, visual].filter(Boolean).join("。").slice(0, 600);

  // 本段台词/口播(已由 Skill2 写成目标语种),交给模型作为人物说出的内容。
  const lines = plan.scenes
    .map((s) => `${s?.voiceover ?? ""}`.trim())
    .filter(Boolean);
  const speech = lines.length ? `。台词(用${langSpeak}说出):${lines.join(" / ")}` : "";

  // 强语言指令放在末尾且不被裁掉:全片对白/口播/配音统一用目标语种,且不要生成任何屏幕字幕。
  const langDirective = `。本片所有人物对白、口播与配音必须使用${langSpeak}发音,不要出现其它语言;全片不要出现任何字幕、文字或硬字幕(no subtitles, no captions, no on-screen text)`;

  return (body + speech + langDirective).slice(0, 900) || "一支商品广告短视频";
}

export const videoGeneration: Skill = {
  name: SkillName.VIDEO_GENERATION,
  async run(ctx) {
    // 合并后,分镜脚本由 Skill2(CREATIVE)直接产出
    const script = ctx.outputs.CREATIVE;
    if (!script) {
      throw new Error("缺少上游 Skill2(创意+分镜脚本)的输出");
    }

    // 语种 / 时长:用户在表单选定,经 run.input 透传到这里。
    const runInput = (ctx.runInput ?? {}) as any;
    const language = getLanguage(
      typeof runInput.language === "string"
        ? runInput.language
        : (script as any)?.language
    );
    const duration = normalizeDuration(runInput.duration); // 15 | 30

    // 画幅:用户表单选定(runInput.aspectRatio)优先,缺省再回退脚本决策,最后默认 9:16。
    const ratio =
      normalizeAspectRatio(runInput.aspectRatio) ??
      (script as any)?.aspectRatio ??
      "9:16";
    // BYOM:被打标签的账号必须用自带的 Seedance 模型 + Key,且只用于本账号自己的任务。
    //  - 非 BYOM 账号:byom 为 null,走平台默认模型/Key。
    //  - BYOM 账号未配置:resolveByomCredential 抛错 → 这里拦截,提示去配置(不消耗平台资源)。
    let byom: { model: string; apiKey: string } | null = null;
    try {
      byom = await resolveByomCredential(ctx.userId);
    } catch (e) {
      const code = e instanceof Error ? e.message : String(e);
      if (code === "BYOM_NOT_CONFIGURED") {
        throw new Error("当前账号已开启自带模型(BYOM),请先在 Account & Billing 填写你的 Seedance Model ID 和 API Key 再生成视频。");
      }
      if (code === "BYOM_MODEL_NOT_SEEDANCE") {
        throw new Error("自带模型(BYOM)仅支持 Seedance 模型,请在 Account & Billing 填写有效的 Seedance Model ID。");
      }
      throw e;
    }
    const videoModelUsed = byom?.model ?? VIDEO_MODEL;
    if (byom) console.log(`  [video] BYOM 账号:使用自带 Seedance 模型 ${byom.model}`);

    // 时长决定分段:15s → 单段一次性生成;30s → 两段(第二段在第一段上续写)。
    const plans = planSegments(script, duration);
    const tosOn = isTosConfigured();
    console.log(
      `  [video] 语种 ${language.label} · 总时长 ${duration}s → 分 ${plans.length} 段生成` +
        (plans.length > 1 ? "(第二段在第一段上 extension)" : "")
    );

    const segments: Array<{
      index: number;
      taskId: string;
      durationSec: number;
      productRefs: string[]; // 本段引用的产品参考图(@URL 解析所得)
      persisted: boolean;
      tosKey: string | null;
      sourceUrl: string; // Ark 原始(临时)URL
      url: string; // 持久化后 URL(未配 TOS 则回退临时 URL)
    }> = [];
    const artifacts: Array<{
      kind: ArtifactKind;
      tosKey: string;
      contentType?: string;
      sizeBytes?: number;
    }> = [];

    // 顺序生成:第二段必须等第一段产出后,基于其 video_url 续写
    let prevVideoUrl: string | undefined;
    let billedTokens = 0; // 火山方舟视频按 token 实际结算,逐段累加(若响应未带 usage 则为 0)
    for (const plan of plans) {
      const prompt = buildSegmentPrompt(script, plan, language.speak);
      const isExtension = plan.index > 0 && !!prevVideoUrl;
      // 本段产品参考图:严格按图还原产品,保证一致性
      const rawRefs = extractRefImages(plan.scenes);
      // 兜底:历史/外部传入的非视频安全格式(如 .bmp)会被 Ark 拒绝("resource not found"),
      // 这里下载并转成 PNG 后重新托管,保证视频模型一定能取到合法图片资源。
      const productRefs: string[] = [];
      for (const ref of rawRefs) {
        try {
          productRefs.push(await ensureVideoSafeImageUrl(ref));
        } catch (e) {
          console.warn(`  [video] 参考图规范化失败,沿用原图: ${ref} -> ${e}`);
          productRefs.push(ref);
        }
      }
      if (productRefs.length) {
        console.log(`  [video] 段${plan.index} 引用 ${productRefs.length} 张产品参考图(reference_image)`);
      }

      const { videoUrl, taskId, raw } = await generateVideo(
        {
          prompt,
          ratio,
          durationSec: plan.durationSec,
          resolution: VIDEO_RESOLUTION,
          // BYOM:账号自带 Seedance 模型 + Key(仅本账号任务);非 BYOM 不传,走平台默认。
          ...(byom ? { model: byom.model, apiKey: byom.apiKey } : {}),
          // extension:把上一段视频作为续写输入
          ...(isExtension ? { videoUrl: prevVideoUrl } : {}),
          // 产品参考图:role reference_image
          ...(productRefs.length ? { referenceImageUrls: productRefs } : {}),
        },
        {
          pollIntervalMs: 5000,
          timeoutMs: 10 * 60 * 1000,
          onTick: (s, elapsed) =>
            console.log(
              `  [video] 段${plan.index}${isExtension ? "(ext)" : ""} ${Math.round(
                elapsed / 1000
              )}s 状态=${s.status}`
            ),
        }
      );

      // 用 Ark 临时 URL 作为下一段续写输入(同一 run 内未过期,无需先转存)
      prevVideoUrl = videoUrl;

      // 累加本段 token 用量(火山方舟在任务结果里回带 usage.total_tokens)
      billedTokens += Number((raw as any)?.usage?.total_tokens) || 0;

      // 转存到 TOS 持久化(每段单独存)
      let finalUrl = videoUrl;
      let artifactKey = videoUrl;
      let sizeBytes: number | undefined;
      let persisted = false;
      if (tosOn) {
        const key = `videos/${ctx.runId}/${taskId}_seg${plan.index}.mp4`;
        console.log(`  [video] 段${plan.index} 转存到 TOS: ${key}`);
        const up = await uploadFromUrl(videoUrl, key, "video/mp4");
        artifactKey = up.key;
        finalUrl = up.url;
        sizeBytes = up.sizeBytes;
        persisted = true;
      } else {
        console.warn(`  [video] ⚠️ TOS 未配置,段${plan.index} 暂存 Ark 临时 URL(约 24h 过期)`);
      }

      segments.push({
        index: plan.index,
        taskId,
        durationSec: plan.durationSec,
        productRefs,
        persisted,
        tosKey: persisted ? artifactKey : null,
        sourceUrl: videoUrl,
        url: finalUrl,
      });
      artifacts.push({
        kind: ArtifactKind.VIDEO,
        tosKey: artifactKey,
        contentType: "video/mp4",
        sizeBytes,
      });
    }

    // 多段 → 调用外部 FFmpeg 拼接服务合成一条完整 mp4;单段则直接用该段。
    // finalVideoUrl 默认指向第一段(兜底:拼接失败也不丢已生成的视频)。
    let finalVideoUrl = segments[0]?.url;
    let stitched:
      | { jobId?: string; url: string; persisted: boolean; tosKey: string | null; modeUsed?: string; elapsedSeconds?: number }
      | { error: string }
      | null = null;

    if (segments.length > 1) {
      try {
        console.log(`  [video] 拼接 ${segments.length} 段为完整成片...`);
        // 用 Ark 临时 URL(确定公网可下载)交给拼接服务
        const r = await stitchVideos(segments.map((s) => s.sourceUrl));
        let url = r.finalVideoUrl;
        let persisted = false;
        let tosKey: string | null = null;
        let sizeBytes: number | undefined;

        if (tosOn) {
          const key = `videos/${ctx.runId}/final_stitched.mp4`;
          console.log(`  [video] 拼接成片转存到 TOS: ${key}`);
          const up = await uploadFromUrl(r.finalVideoUrl, key, "video/mp4");
          url = up.url;
          tosKey = up.key;
          sizeBytes = up.sizeBytes;
          persisted = true;
        }

        artifacts.push({
          kind: ArtifactKind.VIDEO,
          tosKey: tosKey ?? r.finalVideoUrl,
          contentType: "video/mp4",
          sizeBytes,
        });
        finalVideoUrl = url;
        stitched = {
          jobId: r.jobId,
          url,
          persisted,
          tosKey,
          modeUsed: r.modeUsed,
          elapsedSeconds: r.elapsedSeconds,
        };
        console.log(`  [video] ✅ 拼接完成: ${url}`);
      } catch (err) {
        // 拼接失败不致命:保留已生成的分段,finalVideoUrl 回退到第一段
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  [video] ⚠️ 拼接失败,保留分段: ${msg}`);
        stitched = { error: msg };
      }
    }

    // 计费:有 token 用量优先按 token($/百万),否则按各段实际生成秒数 × 分辨率单价。
    // 分辨率未显式指定 → 走 pricing 表里该模型的默认档(当前默认 1080p)。
    const billedSeconds = segments.reduce((a, s) => a + s.durationSec, 0);
    const costUsd = costVideoUsd(VIDEO_MODEL, {
      seconds: billedSeconds,
      tokens: billedTokens || undefined,
      resolution: VIDEO_RESOLUTION,
    });

    return {
      output: {
        model: videoModelUsed,
        byom: Boolean(byom), // 是否用了账号自带模型(BYOM)
        ratio,
        resolution: VIDEO_RESOLUTION,
        language: language.id,
        totalDurationSec: duration,
        billedSeconds,
        billedTokens, // 火山方舟回带的 token 用量(无则为 0)
        segmentCount: segments.length,
        extended: segments.length > 1, // 是否用了 extension 续写
        segments,
        stitched, // 拼接结果(单段时为 null)
      },
      meta: { model: videoModelUsed, promptVersion: PROMPT_VERSION, tokensInput: billedTokens || undefined, costUsd },
      artifacts,
      finalVideoUrl,
    };
  },
};
