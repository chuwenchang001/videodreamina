import { NextResponse } from "next/server";
import { prisma } from "@backend/db.js";
import { getCurrentUser } from "@backend/auth/server.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 最近的图片生成任务列表(用于 /images 的 Recent tasks)。仅当前登录用户;未登录返回空。
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ runs: [] });
  const runs = await prisma.imageRun.findMany({
    where: { userId: user.sub },
    orderBy: { createdAt: "desc" },
    take: 12,
    include: {
      images: { where: { status: "ok" }, select: { imageUrl: true }, take: 1 },
      _count: { select: { images: true } },
    },
  });

  const data = runs.map((r) => {
    const input = (r.input as any) ?? {};
    return {
      id: r.id,
      status: r.status, // PENDING | RUNNING | SUCCEEDED | FAILED
      stage: r.stage,
      createdAt: r.createdAt,
      product: typeof input.product === "string" ? input.product : "",
      platform: typeof input.platform === "string" ? input.platform : "",
      thumb: r.images[0]?.imageUrl ?? null,
      imageCount: r._count.images,
    };
  });

  return NextResponse.json({ runs: data });
}
