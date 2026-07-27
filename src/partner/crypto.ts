// 收款账号等敏感字段的对称加密(AES-256-GCM,密钥由 AUTH_SECRET 派生)。
// 存储格式:iv:tag:ciphertext(均 base64)。仅后台结算时解密用于打款,伙伴端只看脱敏。
import crypto from "node:crypto";

const keyOf = () =>
  crypto.createHash("sha256").update(process.env.AUTH_SECRET || "dev-only-insecure-secret-change-me").digest();

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyOf(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decryptSecret(blob: string): string {
  const [iv, tag, enc] = blob.split(":");
  const decipher = crypto.createDecipheriv("aes-256-gcm", keyOf(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(enc, "base64")), decipher.final()]).toString("utf8");
}

/** 脱敏展示:只露后 4 位。 */
export function maskTail(plain: string): string {
  const s = plain.trim();
  if (s.length <= 4) return "••••";
  return "••••" + s.slice(-4);
}
