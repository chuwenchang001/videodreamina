import { NextResponse } from "next/server";
import { listRuns } from "@backend/repo.js";
import { getCurrentUser } from "@backend/auth/server.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 历史记录:仅当前登录用户的任务。未登录返回空列表(前端不报错)。
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ runs: [] });
    const limitParam = new URL(req.url).searchParams.get("limit");
    const limit = Math.min(Math.max(Number(limitParam) || 50, 1), 100);
    const runs = await listRuns(limit, user.sub);
    return NextResponse.json({ runs });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
