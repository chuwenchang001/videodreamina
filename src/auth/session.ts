// ── 会话:签名 JWT(HS256,Node crypto 实现,无第三方依赖)放在 httpOnly cookie ──
import crypto from "node:crypto";

export const SESSION_COOKIE = "vd_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 天

export interface SessionPayload {
  sub: string; // userId
  email: string;
  name?: string | null;
  image?: string | null;
  iat: number;
  exp: number;
}

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 16) return s;
  // 开发兜底:未配 AUTH_SECRET 时用固定串(重启后会话不失效但跨机不通用)。
  // 生产务必在 .env 配置高熵 AUTH_SECRET。
  if (process.env.NODE_ENV === "production") {
    console.warn("[auth] ⚠️ AUTH_SECRET 未配置,使用开发兜底密钥,生产环境请尽快配置!");
  }
  return "dev-only-insecure-secret-change-me";
}

const b64url = (buf: Buffer | string) =>
  Buffer.from(buf).toString("base64url");

function sign(data: string): string {
  return crypto.createHmac("sha256", secret()).update(data).digest("base64url");
}

/** 签发会话 token(默认 30 天有效)。 */
export function signSession(
  user: { id: string; email: string; name?: string | null; image?: string | null },
  ttlSec = MAX_AGE_SEC
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    name: user.name ?? null,
    image: user.image ?? null,
    iat: now,
    exp: now + ttlSec,
  };
  const body = b64url(JSON.stringify(payload));
  const sig = sign(`${header}.${body}`);
  return `${header}.${body}.${sig}`;
}

/** 校验并解析 token;签名不符或已过期返回 null。 */
export function verifySession(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = sign(`${header}.${body}`);
  // 定长比较防时序攻击
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload?.sub || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** 写入会话 cookie 用的选项。 */
export function sessionCookieOptions(maxAge = MAX_AGE_SEC) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
