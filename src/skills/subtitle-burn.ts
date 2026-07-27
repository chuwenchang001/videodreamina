import { SkillName, ArtifactKind } from "@prisma/client";
import type { Skill, SkillResult } from "./types.js";
import { isTosConfigured, uploadFromUrl } from "../storage/tos.js";
import { AD_LANGUAGES } from "./languages.js";

const PROMPT_VERSION = "subtitle-v1";

// 外部字幕烧制服务(HTTP API)。无默认值:需自行部署一个兼容的服务(契约见 README)。
// 未配置时本步骤降级跳过(除非 SUBTITLE_BURN_REQUIRED=true),保留无字幕成片。
const BURN_API_BASE = process.env.SUBTITLE_API_BASE ?? "";
const BURN_STYLE = process.env.SUBTITLE_STYLE ?? "default";
// 是否把烧字失败视为致命错误(默认否:失败则保留无字幕成片,不丢已生成的视频)。
const BURN_REQUIRED = process.env.SUBTITLE_BURN_REQUIRED === "true";

// 语言 → 字体由烧字服务内部按 language 选择:
//   th→Noto Sans Thai｜zh→Noto Sans CJK TC｜ja→Noto Sans CJK JP｜ko→Noto Sans CJK KR｜其他→Noto Sans
// 这里只负责把 language 透传给服务,字体匹配在服务端完成。

// 从 VIDEO_GENERATION 的 output 里取最终成片 URL:优先拼接成片,否则第一段。
function pickFinalVideoUrl(vg: any): string | undefined {
  const stitchedUrl =
    vg?.stitched && typeof vg.stitched.url === "string"
      ? vg.stitched.url
      : undefined;
  return stitchedUrl ?? vg?.segments?.[0]?.url;
}

interface BurnTaskResult {
  videoUrl: string;
  taskId: string;
  raw: any;
}

// 提交烧字任务并轮询到结束,返回带字幕的 video_url。
async function burnSubtitles(
  videoUrl: string,
  language: string,
  opts?: { pollIntervalMs?: number; timeoutMs?: number; onTick?: (elapsedMs: number) => void }
): Promise<BurnTaskResult> {
  if (!BURN_API_BASE) {
    throw new Error("缺少 SUBTITLE_API_BASE(字幕烧制服务地址,请配置在 .env)");
  }
  const interval = opts?.pollIntervalMs ?? 3000;
  const timeout = opts?.timeoutMs ?? 10 * 60 * 1000;

  // 1) 提交
  const submitRes = await fetch(`${BURN_API_BASE}/api/subtitle/burn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ video_url: videoUrl, language, style: BURN_STYLE }),
  });
  const submitBody: any = await submitRes.json().catch(() => ({}));
  if (!submitRes.ok) {
    // 422:请求体字段非法;其它非 2xx 一并报错
    throw new Error(`提交烧字任务失败 ${submitRes.status}: ${JSON.stringify(submitBody)}`);
  }
  const taskId = submitBody?.task_id;
  if (!taskId) {
    throw new Error(`提交烧字任务:响应缺少 task_id: ${JSON.stringify(submitBody)}`);
  }

  // 2) 轮询(2~5 秒一次;以响应文本里出现 "success" / "failed" 为终态,与服务约定一致)
  const start = Date.now();
  for (;;) {
    const res = await fetch(`${BURN_API_BASE}/api/subtitle/task/${taskId}`);
    const text = await res.text();
    let body: any = {};
    try {
      body = JSON.parse(text);
    } catch {
      /* 非 JSON 时仅靠下面的子串判断终态 */
    }
    opts?.onTick?.(Date.now() - start);

    if (/"success"/.test(text)) {
      const url = body?.video_url;
      if (!url) throw new Error(`烧字成功但无 video_url: ${text}`);
      return { videoUrl: url, taskId, raw: body };
    }
    if (/"failed"/.test(text)) {
      throw new Error(`烧字任务 failed: ${body?.error ?? text}`);
    }
    if (Date.now() - start > timeout) {
      throw new Error(`烧字任务轮询超时(${timeout}ms),taskId=${taskId}`);
    }
    await new Promise((r) => setTimeout(r, interval));
  }
}

export const subtitleBurn: Skill = {
  name: SkillName.SUBTITLE_BURN,
  async run(ctx): Promise<SkillResult> {
    const vg = ctx.outputs.VIDEO_GENERATION;
    const sourceVideoUrl = pickFinalVideoUrl(vg);
    if (!sourceVideoUrl) {
      throw new Error("缺少上游 VIDEO_GENERATION 的成片 URL,无法烧字");
    }

    // 语言:用 run.input 选定的语种(与字体映射 th/zh/ja/ko 对齐);未知则交给服务 auto 识别。
    const runInput = (ctx.runInput ?? {}) as any;
    const rawLang = typeof runInput.language === "string" ? runInput.language : "";
    const language = AD_LANGUAGES.some((l) => l.id === rawLang) ? rawLang : "auto";
    const tosOn = isTosConfigured();

    console.log(`  [subtitle] 烧字 language=${language} 源视频=${sourceVideoUrl}`);

    let burnedUrl: string;
    let taskId: string;
    try {
      const r = await burnSubtitles(sourceVideoUrl, language, {
        pollIntervalMs: 3000,
        timeoutMs: 10 * 60 * 1000,
        onTick: (elapsed) =>
          console.log(`  [subtitle] ${Math.round(elapsed / 1000)}s 轮询中...`),
      });
      burnedUrl = r.videoUrl;
      taskId = r.taskId;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // 致命模式:抛出 → 由编排器 failRun;否则降级:保留无字幕成片作为成片,run 仍完成。
      if (BURN_REQUIRED) throw err;
      console.warn(`  [subtitle] ⚠️ 烧字失败,保留无字幕成片: ${msg}`);
      return {
        output: { burned: false, language, sourceVideoUrl, error: msg },
        meta: { promptVersion: PROMPT_VERSION },
        finalVideoUrl: sourceVideoUrl,
      };
    }

    // 转存带字幕成片到 TOS 持久化(与 video-generation 一致)。
    let finalUrl = burnedUrl;
    let artifactKey = burnedUrl;
    let sizeBytes: number | undefined;
    let persisted = false;
    const artifacts: SkillResult["artifacts"] = [];
    if (tosOn) {
      const key = `videos/${ctx.runId}/final_subtitled.mp4`;
      console.log(`  [subtitle] 转存带字幕成片到 TOS: ${key}`);
      const up = await uploadFromUrl(burnedUrl, key, "video/mp4");
      finalUrl = up.url;
      artifactKey = up.key;
      sizeBytes = up.sizeBytes;
      persisted = true;
      artifacts.push({
        kind: ArtifactKind.VIDEO,
        tosKey: artifactKey,
        contentType: "video/mp4",
        sizeBytes,
      });
    } else {
      console.warn(`  [subtitle] ⚠️ TOS 未配置,带字幕成片暂存服务返回的 URL`);
    }

    console.log(`  [subtitle] ✅ 烧字完成: ${finalUrl}`);
    return {
      output: {
        burned: true,
        language,
        taskId,
        sourceVideoUrl, // 无字幕原片
        subtitledUrl: finalUrl, // 带字幕成片(持久化后)
        persisted,
      },
      meta: { promptVersion: PROMPT_VERSION },
      artifacts,
      finalVideoUrl: finalUrl, // 覆盖为带字幕成片,作为 run 的最终视频
    };
  },
};
