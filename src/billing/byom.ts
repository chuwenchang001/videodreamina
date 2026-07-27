// Bring Your Own Model(BYOM):账号自带 Seedance 模型 + API Key,仅用于该账号自己的视频任务。
import { prisma } from "../db.js";
import { decryptSecret, encryptSecret } from "../partner/crypto.js";

// Seedance 校验:Model ID 必须含 "seedance" 字样(不区分大小写),不支持其它厂家模型。
const SEEDANCE_RE = /seedance/i;
export function isSeedanceModelId(modelId: string | undefined | null): boolean {
  return !!modelId && SEEDANCE_RE.test(modelId.trim());
}

export interface ByomStatus {
  enabled: boolean; // 账号是否被管理员打了 BYOM 标签
  modelId: string | null; // 自带的 Seedance 模型 id(明文,可展示)
  hasKey: boolean; // 是否已配置 API Key(不回传明文)
}

// 取账号的 BYOM 状态(账号页展示用,不含明文 Key)。
export async function getByomStatus(userId: string): Promise<ByomStatus> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { byomEnabled: true, byomModelId: true, byomApiKey: true },
  });
  return {
    enabled: !!u?.byomEnabled,
    modelId: u?.byomModelId ?? null,
    hasKey: !!u?.byomApiKey,
  };
}

// 取账号自带的视频凭据(模型 + 解密后的 Key),仅供该账号自己的视频任务使用。
//  - 返回 null:该账号不是 BYOM,走平台默认模型/Key。
//  - 抛 "BYOM_NOT_CONFIGURED":BYOM 账号但还没填模型/Key → 上游应拦截报错。
//  - 抛 "BYOM_MODEL_NOT_SEEDANCE":配置的模型不是 Seedance → 拦截。
export async function resolveByomCredential(
  userId: string | null | undefined
): Promise<{ model: string; apiKey: string } | null> {
  if (!userId) return null;
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { byomEnabled: true, byomModelId: true, byomApiKey: true },
  });
  if (!u?.byomEnabled) return null; // 非 BYOM 账号 → 平台默认
  if (!u.byomModelId || !u.byomApiKey) throw new Error("BYOM_NOT_CONFIGURED");
  if (!isSeedanceModelId(u.byomModelId)) throw new Error("BYOM_MODEL_NOT_SEEDANCE");
  return { model: u.byomModelId, apiKey: decryptSecret(u.byomApiKey) };
}

// 账号自己保存 BYOM 配置(model id + key)。校验 Seedance;key 加密存储。
// 仅 byomEnabled 账号可保存(上游已鉴权)。
export async function saveByomConfig(userId: string, modelId: string, apiKey: string) {
  const mid = modelId.trim();
  if (!isSeedanceModelId(mid)) throw new Error("BYOM_MODEL_NOT_SEEDANCE");
  const key = apiKey.trim();
  if (!key) throw new Error("BYOM_KEY_REQUIRED");
  await prisma.user.update({
    where: { id: userId },
    data: { byomModelId: mid, byomApiKey: encryptSecret(key) },
  });
}

// ── 管理员后台 ──────────────────────────────────────────────────────────
// 按邮箱打/取消 BYOM 标签。取消标签不清空已填的模型/key(便于重新开启),只关闸门。
export async function setByomEnabled(email: string, enabled: boolean) {
  const u = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true } });
  if (!u) throw new Error("USER_NOT_FOUND");
  await prisma.user.update({ where: { id: u.id }, data: { byomEnabled: enabled } });
}

// 已打 BYOM 标签的账号列表(后台展示):邮箱 + 是否已配置模型/key(key 只露后 4 位)。
export async function listByomUsers() {
  const users = await prisma.user.findMany({
    where: { byomEnabled: true },
    select: { email: true, byomModelId: true, byomApiKey: true, createdAt: true },
    orderBy: { updatedAt: "desc" },
  });
  return users.map((u) => ({
    email: u.email,
    modelId: u.byomModelId ?? null,
    keyMask: u.byomApiKey ? "••••（已配置）" : null,
    createdAt: u.createdAt,
  }));
}
