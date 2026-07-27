// 验证 720p 确实进了发往 Seedance 的请求体——不真正生成视频(不花钱)。
// 做法:拦截 global.fetch,跑真实的 createVideoTask 代码路径,打印它构造的 POST body。
import "dotenv/config";

const captured: any[] = [];
const realFetch = global.fetch;
// @ts-ignore 仅本脚本内替换,捕获请求后返回假任务 id,不打真实接口
global.fetch = (async (url: any, init: any) => {
  captured.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  return new Response(JSON.stringify({ id: "verify_fake_task" }), { status: 200 });
}) as any;

async function main() {
  const { createVideoTask } = await import("./llm/video.js");

  // 模拟 skill 在 720p 下对单段的调用入参(与 video-generation.ts 传入一致)
  await createVideoTask({
    prompt: "一支商品广告短视频",
    ratio: "9:16",
    durationSec: 15,
    resolution: process.env.VIDEO_RESOLUTION ?? "720p",
    referenceImageUrls: ["https://example.com/ref.png"],
  });

  global.fetch = realFetch;

  const req = captured[0];
  const text = req?.body?.content?.[0]?.text ?? "";
  console.log("→ POST", req?.url);
  console.log("→ model:", req?.body?.model);
  console.log("→ text 字段:", text);
  console.log("→ content 角色:", (req?.body?.content ?? []).map((c: any) => c.role ?? c.type).join(", "));
  console.log();
  const ok = /--resolution 720p/.test(text);
  console.log(ok ? "✅ 通过:请求体含 `--resolution 720p`" : "❌ 失败:未发现 720p flag");
  process.exit(ok ? 0 : 1);
}
main();
