import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { canCreateImage } from "@backend/billing/subscription.js";
import { enqueueImagePipeline } from "@backend/image-jobs.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 启动图片广告管线:建 ImageRun → 入队(常驻 worker 跑,web 重启不丢)→ 立即返回 runId。
// worker 各 skill 完成时落 ImageStep,成图落 GeneratedImage,前端轮询 ImageRun。
export async function POST(req: Request) {
  try {
    // 强制登录:未登录直接 401(前端会弹登录框)
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    // 订阅闸门:需有可用订阅且图片配额未用尽
    const gate = await canCreateImage(user.sub);
    if (!gate.allowed) {
      const isQuota = gate.reason === "quota_exceeded";
      return NextResponse.json(
        {
          error: isQuota ? "本期图片配额已用完,下个周期重置或升级套餐" : "请先订阅套餐后再生成",
          code: isQuota ? "QUOTA_EXCEEDED" : "NO_SUBSCRIPTION",
          reason: gate.reason,
          quota: isQuota ? { limit: gate.limit, used: gate.used, remaining: gate.remaining } : undefined,
        },
        { status: 402 }
      );
    }

    const body = await req.json();
    const product = typeof body?.product === "string" ? body.product.trim() : "";
    if (!product) {
      return NextResponse.json({ error: "请填写产品描述" }, { status: 400 });
    }

    // 用户多选的图片类型(Image Type);只保留字符串项。空数组/缺省 → 交给策略 AI 自由规划。
    const imageTypes = Array.isArray(body?.imageTypes)
      ? body.imageTypes.filter((x: unknown) => typeof x === "string" && x)
      : undefined;
    // 每种 Image Type 出 2 张图 → 数量由类型数派生;无选型时回退默认 4 张由 AI 规划。
    const assetCount = imageTypes && imageTypes.length ? imageTypes.length * 2 : 4;

    const input = {
      product,
      // market 落库到 ImageRun.input(pipeline 用 .passthrough() 透传、各 skill 忽略)
      market: typeof body?.market === "string" ? body.market : null,
      features: Array.isArray(body?.features)
        ? body.features.filter((f: unknown) => typeof f === "string" && f)
        : [],
      brandTone: typeof body?.brandTone === "string" ? body.brandTone : undefined,
      platform: typeof body?.platform === "string" ? body.platform : "tiktok",
      region: typeof body?.region === "string" && body.region ? body.region : undefined,
      objective: typeof body?.objective === "string" && body.objective ? body.objective : undefined,
      language: typeof body?.language === "string" ? body.language : "en",
      assetCount,
      imageTypes,
      // 促销信息:仅当选了 promotion 类型时前端才传。原价字符串 + 折扣比例(% off)。
      promotion:
        body?.promotion && typeof body.promotion === "object"
          ? {
              originalPrice:
                typeof body.promotion.originalPrice === "string"
                  ? body.promotion.originalPrice
                  : undefined,
              discountPercent: Number(body.promotion.discountPercent) || undefined,
            }
          : undefined,
      productImageUrl:
        typeof body?.productImageUrl === "string" ? body.productImageUrl : undefined,
      generate: body?.generate === false ? false : true,
    };

    // 建 run + 入队(真正生成在常驻 worker 里跑;web 重启不再杀死在途任务)。
    const runId = await enqueueImagePipeline({ input, userId: user.sub });

    return NextResponse.json({ jobId: runId });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
