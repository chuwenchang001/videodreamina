import { NextResponse } from "next/server";
import { prisma } from "@backend/db.js";
import { getCurrentUser } from "@backend/auth/server.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 轮询某次图片生成:从 ImageRun + steps 重建前端需要的 { status, stage, result }。
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const run = await prisma.imageRun.findUnique({
    where: { id },
    include: { steps: true },
  });
  if (!run) {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }

  const out = (skill: string) =>
    run.steps.find((s) => s.skillName === (skill as any))?.output ?? null;

  const result = {
    productUnderstanding: out("PRODUCT_UNDERSTANDING"),
    audience: out("AUDIENCE_UNDERSTANDING"),
    strategy: out("CREATIVE_STRATEGY"),
    prompts: out("PROMPT_ORCHESTRATION"),
    images: out("IMAGE_GENERATION"),
  };

  const status =
    run.status === "SUCCEEDED" ? "done" : run.status === "FAILED" ? "error" : "running";

  return NextResponse.json({
    id: run.id,
    status,
    stage: run.stage,
    error: run.error,
    result,
  });
}

// 删除一条图片历史记录(连同 steps / generated images 级联删除)。
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { id } = await params;
  try {
    const res = await prisma.imageRun.deleteMany({ where: { id, userId: user.sub } });
    if (res.count === 0) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
