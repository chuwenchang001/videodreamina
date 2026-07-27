import { NextResponse } from "next/server";
import { getRunDetail, deleteRunOwned } from "@backend/repo.js";
import { getCurrentUser } from "@backend/auth/server.js";

export const runtime = "nodejs";

// 轮询某 run 的状态:步骤进度 + Skill1 输出(供编辑)+ 成片 URL。
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const detail = await getRunDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "run 不存在" }, { status: 404 });
    }

    const steps = detail.steps.map((s) => ({
      skillName: s.skillName,
      status: s.status,
      latencyMs: s.latencyMs,
    }));

    const succeeded = (name: string) =>
      detail.steps.find((s) => s.skillName === name && s.status === "SUCCEEDED");
    const failed = detail.steps.find((s) => s.status === "FAILED");

    const puStep = succeeded("PRODUCT_UNDERSTANDING");
    const vgStep = succeeded("VIDEO_GENERATION");

    return NextResponse.json({
      runId: detail.id,
      runStatus: detail.status,
      steps,
      productUnderstanding: puStep?.output ?? null,
      video: vgStep?.output ?? null,
      finalVideoUrl: detail.finalVideoUrl ?? null,
      error: failed ? (failed.error as any)?.message ?? "生成失败" : null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// 删除一条历史记录(连同其 steps/artifacts 级联删除)。
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const { id } = await params;
    const ok = await deleteRunOwned(id, user.sub);
    if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
