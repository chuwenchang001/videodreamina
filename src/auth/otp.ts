// 邮箱一次性验证码(OTP):生成 → 哈希入库 → 发信 → 校验。明文不落库。
import crypto from "node:crypto";
import { prisma } from "../db.js";
import { sendMail } from "./email.js";

const TTL_MS = 10 * 60 * 1000; // 10 分钟有效
const MAX_ATTEMPTS = 5; // 单个验证码最多尝试 5 次
const RESEND_COOLDOWN_MS = 30 * 1000; // 30s 内不重复发

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isValidEmail = (e: string) => EMAIL_RE.test(e);

function hashCode(email: string, code: string): string {
  const pepper = process.env.AUTH_SECRET || "dev-only-insecure-secret-change-me";
  return crypto.createHash("sha256").update(`${email}:${code}:${pepper}`).digest("hex");
}

function genCode(): string {
  // 6 位数字,前导零保留
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

/** 申请验证码:限频 → 生成 → 入库 → 发信。返回是否真实发出(开发回退为 false)。 */
export async function requestOtp(rawEmail: string): Promise<{ delivered: boolean }> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) throw new Error("邮箱格式不正确");

  const recent = await prisma.emailOtp.findFirst({
    where: { email, consumedAt: null, createdAt: { gt: new Date(Date.now() - RESEND_COOLDOWN_MS) } },
    orderBy: { createdAt: "desc" },
  });
  if (recent) throw new Error("验证码刚发送过,请稍后再试");

  const code = genCode();
  await prisma.emailOtp.create({
    data: { email, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + TTL_MS) },
  });

  return sendMail({
    to: email,
    subject: "Your VideoDreamina verification code",
    text: `Your verification code is ${code}. It expires in 10 minutes.\n\n如非本人操作请忽略此邮件。`,
    html: `<p>Your verification code is <b style="font-size:20px;letter-spacing:2px">${code}</b>.</p><p>It expires in 10 minutes. 如非本人操作请忽略此邮件。</p>`,
  });
}

/** 校验验证码:取最新未消费且未过期者,限次比对;成功标记已消费。 */
export async function verifyOtp(rawEmail: string, code: string): Promise<boolean> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email) || !/^\d{6}$/.test(code)) return false;

  const otp = await prisma.emailOtp.findFirst({
    where: { email, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) return false;
  if (otp.attempts >= MAX_ATTEMPTS) return false;

  await prisma.emailOtp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });

  const ok =
    otp.codeHash.length === hashCode(email, code).length &&
    crypto.timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(hashCode(email, code)));
  if (!ok) return false;

  await prisma.emailOtp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  return true;
}
