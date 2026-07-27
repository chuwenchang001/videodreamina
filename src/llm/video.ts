import "dotenv/config";
import { OPENAI_BASE_URL } from "./openai.js";

// 视频生成走 ModelArk 的异步任务接口(非 OpenAI 兼容那套),用原生 fetch 调用。
const ARK_BASE =
  OPENAI_BASE_URL ?? "https://ark.ap-southeast.bytepluses.com/api/v3";

// 视频模型可配。默认用账号里就有的 t2v lite(便宜、快,适合先打通)。
export const VIDEO_MODEL =
  process.env.VIDEO_MODEL ?? "seedance-1-0-lite-t2v-250428";

// apiKey 可由调用方传入(BYOM:账号自带 Key);否则用平台默认 OPENAI_API_KEY。
function authHeaders(apiKey?: string) {
  const key = apiKey || process.env.OPENAI_API_KEY;
  if (!key) throw new Error("缺少 API Key(ModelArk key)");
  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

export interface VideoTaskInput {
  prompt: string;
  imageUrl?: string; // 图生视频(可选,默认作首帧)
  videoUrl?: string; // 视频续写 extension:基于该视频续写下一段(Seedance 2.0 支持,无需取末帧)
  referenceImageUrls?: string[]; // 参考图(role: reference_image):产品一致性,非首帧,模型据此还原产品外观
  ratio?: string; // 画幅,如 9:16
  durationSec?: number;
  resolution?: string; // 480p / 720p / 1080p
  model?: string;
  apiKey?: string; // BYOM:账号自带的 API Key(仅该账号自己的任务里使用);缺省走平台默认
}

// 创建视频生成任务,返回 task id。
export async function createVideoTask(input: VideoTaskInput): Promise<string> {
  // seedance 的参数以文本命令形式附加在 prompt 末尾(如 --ratio 9:16 --duration 5)
  const flags: string[] = [];
  if (input.ratio) flags.push(`--ratio ${input.ratio}`);
  if (input.durationSec) flags.push(`--duration ${input.durationSec}`);
  if (input.resolution) flags.push(`--resolution ${input.resolution}`);
  const text = flags.length ? `${input.prompt} ${flags.join(" ")}` : input.prompt;

  const content: any[] = [{ type: "text", text }];
  if (input.imageUrl) {
    content.push({ type: "image_url", image_url: { url: input.imageUrl } });
  }
  // 视频续写:把上一段视频作为续写输入,Seedance 2.0 在其基础上 extension。
  // Ark 要求引用视频带 role: "reference_video",否则报 InvalidParameter。
  if (input.videoUrl) {
    content.push({
      type: "video_url",
      video_url: { url: input.videoUrl },
      role: "reference_video",
    });
  }
  // 产品参考图:role: "reference_image",让模型严格按图还原产品(非首帧),保证一致性。
  for (const url of input.referenceImageUrls ?? []) {
    content.push({
      type: "image_url",
      image_url: { url },
      role: "reference_image",
    });
  }

  const res = await fetch(`${ARK_BASE}/contents/generations/tasks`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({ model: input.model ?? VIDEO_MODEL, content }),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`创建视频任务失败 ${res.status}: ${JSON.stringify(body)}`);
  }
  if (!body?.id) {
    throw new Error(`创建视频任务:响应缺少 task id: ${JSON.stringify(body)}`);
  }
  return body.id as string;
}

export interface VideoTaskStatus {
  id: string;
  status: string; // queued | running | succeeded | failed | cancelled
  videoUrl?: string;
  error?: unknown;
  raw: any;
}

// 查询任务状态。apiKey 与建任务时一致(BYOM 任务用账号自带 Key)。
export async function getVideoTask(id: string, apiKey?: string): Promise<VideoTaskStatus> {
  const res = await fetch(`${ARK_BASE}/contents/generations/tasks/${id}`, {
    method: "GET",
    headers: authHeaders(apiKey),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`查询视频任务失败 ${res.status}: ${JSON.stringify(body)}`);
  }
  return {
    id: body?.id ?? id,
    status: body?.status ?? "unknown",
    videoUrl: body?.content?.video_url,
    error: body?.error,
    raw: body,
  };
}

// 建任务 + 轮询到结束,返回视频 URL。
export async function generateVideo(
  input: VideoTaskInput,
  opts?: {
    pollIntervalMs?: number;
    timeoutMs?: number;
    onTick?: (s: VideoTaskStatus, elapsedMs: number) => void;
  }
): Promise<{ videoUrl: string; taskId: string; raw: any }> {
  const interval = opts?.pollIntervalMs ?? 5000;
  const timeout = opts?.timeoutMs ?? 6 * 60 * 1000;

  const taskId = await createVideoTask(input);
  const start = Date.now();

  for (;;) {
    const s = await getVideoTask(taskId, input.apiKey);
    opts?.onTick?.(s, Date.now() - start);

    if (s.status === "succeeded") {
      if (!s.videoUrl) {
        throw new Error(`任务成功但无 video_url: ${JSON.stringify(s.raw)}`);
      }
      return { videoUrl: s.videoUrl, taskId, raw: s.raw };
    }
    if (s.status === "failed" || s.status === "cancelled") {
      throw new Error(`视频任务 ${s.status}: ${JSON.stringify(s.error ?? s.raw)}`);
    }
    if (Date.now() - start > timeout) {
      throw new Error(`视频任务轮询超时(${timeout}ms),最后状态: ${s.status}`);
    }
    await new Promise((r) => setTimeout(r, interval));
  }
}
