import { NextResponse } from "next/server";
import { uploadProductImageBuffer } from "@backend/storage/tos.js";

export const runtime = "nodejs";

// 接收 multipart 文件,上传到 TOS,返回公网 URL(供 Skill1 的 productImageUrl)。
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "缺少 file" }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "仅支持图片文件" }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    // 按真实字节决定格式并规范化:把非视频安全格式(如 .bmp)转 PNG,
    // 确保后续 Ark 视频模型能取到合法图片资源,不再报 "resource not found"。
    const { url, sizeBytes } = await uploadProductImageBuffer(buf);
    return NextResponse.json({ url, sizeBytes });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
