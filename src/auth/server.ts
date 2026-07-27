// 服务端读取当前登录用户(从 httpOnly cookie 解析会话)。仅在 route handler / server 用。
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession, type SessionPayload } from "./session.js";

export async function getCurrentUser(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token);
}

/** 取不到登录用户时抛错(配合路由 try/catch 返回 401)。 */
export class UnauthorizedError extends Error {
  constructor() {
    super("unauthorized");
    this.name = "UnauthorizedError";
  }
}

export async function requireUser(): Promise<SessionPayload> {
  const u = await getCurrentUser();
  if (!u) throw new UnauthorizedError();
  return u;
}
