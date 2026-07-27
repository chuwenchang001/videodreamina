// 用户查找/创建:邮箱 OTP 登录 与 Google 绑定登录共用。
import { prisma } from "../db.js";
import { normalizeEmail } from "./otp.js";
import { hashPassword, verifyPassword } from "./password.js";

export interface AuthedUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

/** 查询邮箱注册状态:是否已注册、是否已设密码、是否绑定 Google。供前端分流登录方式。 */
export async function getAuthStatus(
  rawEmail: string
): Promise<{ exists: boolean; hasPassword: boolean; hasGoogle: boolean }> {
  const email = normalizeEmail(rawEmail);
  const user = await prisma.user.findUnique({
    where: { email },
    select: { passwordHash: true, accounts: { where: { provider: "google" }, select: { id: true } } },
  });
  return {
    exists: Boolean(user),
    hasPassword: Boolean(user?.passwordHash),
    hasGoogle: Boolean(user?.accounts?.length),
  };
}

/** 邮箱 OTP 验证通过后:按邮箱 upsert 用户并标记邮箱已验证。返回用户及是否已设密码。 */
export async function findOrCreateByEmail(rawEmail: string): Promise<AuthedUser & { hasPassword: boolean; isNew: boolean }> {
  const email = normalizeEmail(rawEmail);
  const before = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const user = await prisma.user.upsert({
    where: { email },
    update: { emailVerified: new Date() },
    create: { email, emailVerified: new Date() },
  });
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    hasPassword: Boolean(user.passwordHash),
    isNew: !before,
  };
}

/** 为指定用户设置/重置登录密码。 */
/** 更新昵称(账号中心可改)。空串归一为 null。 */
export async function updateUserName(userId: string, name: string): Promise<AuthedUser> {
  const trimmed = name.trim();
  const user = await prisma.user.update({
    where: { id: userId },
    data: { name: trimmed || null },
  });
  return { id: user.id, email: user.email, name: user.name, image: user.image };
}

export async function setUserPassword(userId: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
}

/** 邮箱+密码登录:校验通过返回用户,否则返回 null(不区分「无此用户」与「密码错」)。 */
export async function loginWithPassword(rawEmail: string, password: string): Promise<AuthedUser | null> {
  const email = normalizeEmail(rawEmail);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) return null;
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;
  return { id: user.id, email: user.email, name: user.name, image: user.image };
}

/** Google 登录:按 (provider, sub) 找绑定;无则按邮箱关联或新建,并补建 Account。 */
export async function findOrCreateByGoogle(profile: {
  sub: string;
  email: string;
  name?: string | null;
  picture?: string | null;
}): Promise<AuthedUser & { isNew: boolean }> {
  const email = normalizeEmail(profile.email);

  const existing = await prisma.account.findUnique({
    where: { provider_providerAccountId: { provider: "google", providerAccountId: profile.sub } },
    include: { user: true },
  });
  if (existing) {
    const u = existing.user;
    return { id: u.id, email: u.email, name: u.name, image: u.image, isNew: false };
  }

  // 该邮箱此前是否已有账号(有 = 只是关联 Google,不算新注册;无 = 全新注册)
  const beforeUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });

  // 同邮箱已存在 → 关联到该用户;否则新建用户。补全缺失的 name/image。
  const user = await prisma.user.upsert({
    where: { email },
    update: {
      emailVerified: new Date(),
      name: profile.name ?? undefined,
      image: profile.picture ?? undefined,
    },
    create: {
      email,
      name: profile.name ?? null,
      image: profile.picture ?? null,
      emailVerified: new Date(),
    },
  });

  await prisma.account.create({
    data: { userId: user.id, provider: "google", providerAccountId: profile.sub },
  });

  return { id: user.id, email: user.email, name: user.name, image: user.image, isNew: !beforeUser };
}
