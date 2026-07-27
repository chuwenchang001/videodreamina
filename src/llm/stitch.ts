import "dotenv/config";

// 视频拼接服务(外部 FFmpeg stitch)。同步接口:POST {videos:[url...]} → 返回拼接成片 URL。
// URL/Token 均走环境变量,无默认值:需自行部署一个兼容的拼接服务(契约见 README)。
// 未配置时 stitchVideos 抛错,由调用方降级为"不拼接、保留分段视频"。
export const STITCH_API_URL = process.env.STITCH_API_URL || "";

export interface StitchResult {
  finalVideoUrl: string;
  jobId?: string;
  segments?: number;
  modeUsed?: string;
  elapsedSeconds?: number;
}

// 按顺序把多段视频 URL 拼接为一条完整视频,返回成片 URL。
export async function stitchVideos(videoUrls: string[]): Promise<StitchResult> {
  if (!STITCH_API_URL) {
    throw new Error("缺少 STITCH_API_URL(视频拼接服务地址,请配置在 .env)");
  }
  const token = process.env.STITCH_API_TOKEN;
  if (!token) {
    throw new Error("缺少 STITCH_API_TOKEN(视频拼接服务 Bearer Token,请配置在 .env)");
  }
  if (!Array.isArray(videoUrls) || videoUrls.length < 2) {
    throw new Error("stitchVideos 需要至少 2 个视频 URL");
  }

  const res = await fetch(STITCH_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ videos: videoUrls }),
  });

  const body: any = await res.json().catch(() => ({}));
  if (!res.ok || !body?.success || !body?.final_video_url) {
    throw new Error(`视频拼接失败 ${res.status}: ${JSON.stringify(body)}`);
  }

  return {
    finalVideoUrl: body.final_video_url,
    jobId: body.job_id,
    segments: body.segments,
    modeUsed: body.mode_used,
    elapsedSeconds: body.elapsed_seconds,
  };
}
