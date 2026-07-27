import { NextResponse } from "next/server";
import { overrideProductUnderstanding } from "@backend/repo.js";
import { enqueueProduce } from "@backend/pipeline-jobs.js";

export const runtime = "nodejs";

// 阶段二:用户编辑/确认创意方向后,覆盖 Skill1 输出 → 入队 Skill2+3(脚本→视频→拼接)。
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const edited = body?.productUnderstanding;
    if (!edited || typeof edited !== "object") {
      return NextResponse.json(
        { error: "缺少编辑后的 productUnderstanding" },
        { status: 400 }
      );
    }

    await overrideProductUnderstanding(id, edited);
    await enqueueProduce(id);

    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
