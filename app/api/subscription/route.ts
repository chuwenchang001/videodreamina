import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { getSubscriptionStatus } from "@backend/billing/subscription.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 当前账号的订阅 + 配额概览:当前套餐、计费周期、剩余视频/图片配额、最近用量明细。
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const s = await getSubscriptionStatus(user.sub);

  const sub = s.subscription;
  const plan = s.plan;
  const subscription =
    sub && plan
      ? {
          plan: plan.id,
          planName: plan.name,
          status: sub.status,
          usable: s.usable,
          periodStart: sub.periodStart,
          periodEnd: sub.periodEnd,
          cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          manageable: Boolean(sub.stripeCustomerId),
          features: plan.features,
          quotas: {
            videos: { limit: plan.quotas.videos, used: sub.videosUsed, remaining: Math.max(0, plan.quotas.videos - sub.videosUsed) },
            images: { limit: plan.quotas.images, used: sub.imagesUsed, remaining: Math.max(0, plan.quotas.images - sub.imagesUsed) },
          },
        }
      : null;

  return NextResponse.json({
    user: s.user
      ? {
          email: s.user.email,
          name: s.user.name,
          image: s.user.image,
          createdAt: s.user.createdAt,
          emailVerified: !!s.user.emailVerified,
        }
      : null,
    subscription,
    freeTrial: s.freeTrial,
    usage: s.usage.map((u) => ({
      id: u.id,
      kind: u.kind,
      quantity: u.quantity,
      runId: u.runId,
      imageRunId: u.imageRunId,
      description: u.description,
      createdAt: u.createdAt,
    })),
  });
}
