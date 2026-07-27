import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";
import { getByomStatus, saveByomConfig } from "@backend/billing/byom.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 账号自助管理自带模型(BYOM)配置。仅 byomEnabled 账号可用。
// GET  → { enabled, modelId, hasKey }
// POST { modelId, apiKey } → 校验 Seedance + 加密保存 key
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const status = await getByomStatus(u.sub);
  return NextResponse.json(status);
}

export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (!u) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const status = await getByomStatus(u.sub);
  if (!status.enabled) {
    return NextResponse.json({ error: "当前账号未开启自带模型(BYOM)", code: "BYOM_DISABLED" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { modelId?: string; apiKey?: string };
  const modelId = typeof body.modelId === "string" ? body.modelId.trim() : "";
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!modelId || !apiKey) {
    return NextResponse.json({ error: "请填写 Model ID 和 API Key" }, { status: 422 });
  }

  try {
    await saveByomConfig(u.sub, modelId, apiKey);
    const next = await getByomStatus(u.sub);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "BYOM_MODEL_NOT_SEEDANCE") {
      return NextResponse.json(
        { error: "Model ID 必须是 Seedance 模型(需包含 seedance 字样)", code: "NOT_SEEDANCE" },
        { status: 422 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
