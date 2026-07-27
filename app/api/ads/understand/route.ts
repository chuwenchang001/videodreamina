import { NextResponse } from "next/server";
import { enqueuePipeline } from "@backend/pipeline-jobs.js";
import { getLanguage, normalizeDuration, normalizeAspectRatio } from "@backend/skills/languages.js";
import { PLATFORM_IDS } from "@backend/skills/product-understanding/taxonomy.js";
import { getCurrentUser } from "@backend/auth/server.js";
import { canCreateVideo } from "@backend/billing/subscription.js";
import { getByomStatus } from "@backend/billing/byom.js";

export const runtime = "nodejs";

// 未知/非法平台值(如前端误传 label "Lazada")回退默认,避免 Skill1 的 enum 校验直接 500。
function normalizePlatform(v: unknown): (typeof PLATFORM_IDS)[number] {
  return typeof v === "string" && (PLATFORM_IDS as readonly string[]).includes(v)
    ? (v as (typeof PLATFORM_IDS)[number])
    : "douyin";
}

// 阶段一:接收产品信息 → 建 run + 入队 Skill1 → 返回 runId。前端随后轮询状态。
export async function POST(req: Request) {
  try {
    // 强制登录:未登录直接 401(前端会弹登录框)
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    // BYOM 闸门:被打标签的账号必须先配置自带 Seedance 模型/Key,否则提交即拦截(避免白跑前两步)。
    const byomStatus = await getByomStatus(user.sub);
    if (byomStatus.enabled && (!byomStatus.modelId || !byomStatus.hasKey)) {
      return NextResponse.json(
        {
          error: "当前账号已开启自带模型(BYOM),请先在 Account & Billing 填写你的 Seedance Model ID 和 API Key 再生成视频。",
          code: "BYOM_NOT_CONFIGURED",
        },
        { status: 400 }
      );
    }

    // 订阅闸门:需有可用订阅且视频配额未用尽
    const gate = await canCreateVideo(user.sub);
    if (!gate.allowed) {
      const isQuota = gate.reason === "quota_exceeded";
      return NextResponse.json(
        {
          error: isQuota ? "本期视频配额已用完,下个周期重置或升级套餐" : "请先订阅套餐后再生成",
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

    const input = {
      product,
      // market(国内/出海/东南亚)落库到 run.input,便于分账与分析;阶段一无需迁移 schema。
      market: typeof body?.market === "string" ? body.market : null,
      features: Array.isArray(body?.features)
        ? body.features.filter((f: unknown) => typeof f === "string" && f)
        : [],
      price: typeof body?.price === "string" ? body.price : undefined,
      scenario: typeof body?.scenario === "string" ? body.scenario : undefined,
      brandTone: typeof body?.brandTone === "string" ? body.brandTone : undefined,
      platform: normalizePlatform(body?.platform),
      videoType:
        typeof body?.videoType === "string" ? body.videoType : "spoken_grass",
      // 语种(中文/英文/印尼文/泰文/越南语/日文/韩文)与时长(15/30),归一化后入库
      language: getLanguage(
        typeof body?.language === "string" ? body.language : undefined
      ).id,
      duration: normalizeDuration(body?.duration),
      // 画幅:用户选定(白名单内)入库;非法/缺省存 null,由 Skill3 回退脚本决策。
      aspectRatio: normalizeAspectRatio(body?.aspectRatio) ?? undefined,
      productImageUrl:
        typeof body?.productImageUrl === "string"
          ? body.productImageUrl
          : undefined,
      productImageUrls: Array.isArray(body?.productImageUrls)
        ? body.productImageUrls.filter((u: unknown) => typeof u === "string" && u)
        : undefined,
    };

    // 一口气跑完整条管线(理解 → 创意 → 视频),不再等用户确认。
    const runId = await enqueuePipeline({
      title: `广告生成: ${product.slice(0, 40)}`,
      input,
      userId: user.sub,
    });
    return NextResponse.json({ runId });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
