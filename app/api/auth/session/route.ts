import { NextResponse } from "next/server";
import { getCurrentUser } from "@backend/auth/server.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 当前登录用户(给前端 AuthProvider 初始化用)。
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return NextResponse.json({ user: null });
  return NextResponse.json({
    user: { id: u.sub, email: u.email, name: u.name ?? null, image: u.image ?? null },
  });
}
