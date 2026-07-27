// 密码哈希(scrypt,node:crypto 实现,无第三方依赖)。存储格式:scrypt$<salt_b64url>$<hash_b64url>
import { scrypt as _scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const KEYLEN = 64;
export const MIN_PASSWORD_LEN = 8;

/** 校验密码强度;不合规返回错误文案,合规返回 null。 */
export function passwordError(pw: string): string | null {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD_LEN) {
    return `密码至少 ${MIN_PASSWORD_LEN} 位`;
  }
  if (pw.length > 200) return "密码过长";
  return null;
}

/** 生成 scrypt 哈希(含随机 salt)。 */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, KEYLEN);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/** 定长比较校验密码;格式不符或不匹配返回 false。 */
export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "base64url");
  const expected = Buffer.from(parts[2], "base64url");
  const actual = await scrypt(pw, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
