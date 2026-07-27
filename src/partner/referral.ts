// ── 分销归属(referral attribution)──────────────────────────────────────────
// 访客点伙伴专属链接 /r/<code> → 种 cookie vd_ref → 在主页正常注册 → 注册那一刻把
// 该新账号挂到对应伙伴名下(referrerPartnerId)。归属只在「新注册」发生,且终身锁定。

import { prisma } from "../db.js";

export const REF_COOKIE = "vd_ref";
export const REF_COOKIE_MAX_AGE = 60 * 60 * 24 * 90; // 90 天

/** 推荐码 → 有效伙伴 userId(用户存在且已开通分销);否则 null。 */
export async function resolvePartnerByCode(code: string | undefined | null): Promise<string | null> {
  if (!code) return null;
  const u = await prisma.user.findUnique({
    where: { referralCode: code },
    select: { id: true, isPartner: true },
  });
  return u && u.isPartner ? u.id : null;
}

/** 新注册用户归属:把有效推荐码对应的伙伴写到 referrerPartnerId。
 *  仅当当前为空(updateMany 条件)且非自荐时生效;无效码/自荐则静默跳过。 */
export async function attributeReferral(newUserId: string, code: string | undefined | null): Promise<boolean> {
  const partnerId = await resolvePartnerByCode(code);
  if (!partnerId || partnerId === newUserId) return false;
  const res = await prisma.user.updateMany({
    where: { id: newUserId, referrerPartnerId: null },
    data: { referrerPartnerId: partnerId },
  });
  return res.count > 0;
}
