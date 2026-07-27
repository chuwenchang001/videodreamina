// ── 收款银行信息(结构化)──────────────────────────────────────────────────────
// 银行打款需要的全部字段(账号 + SWIFT + 开户行 + 地址等)整体序列化后加密,存进
// PartnerPayoutAccount.accountRef(沿用原加密列,无需改表)。仅后台结算时解密用于打款,
// 伙伴端只看账号脱敏。兼容旧格式:若解出的明文不是 JSON,则视为「纯账号」字符串。
import { encryptSecret, decryptSecret, maskTail } from "./crypto.js";

export interface BankDetails {
  accountNumber: string; // 银行账号 / IBAN(必填)
  swift?: string; // SWIFT / BIC(国际电汇必填)
  bankName?: string; // 开户银行名称
  bankAddress?: string; // 银行地址 / 支行
  holderAddress?: string; // 收款人地址(部分银行电汇需要)
  routing?: string; // 其它:Routing/ABA/IFSC/联行号等
}

/** 结构化银行信息 → 加密 blob(存 accountRef)。 */
export function encodeBankAccount(d: BankDetails): string {
  const clean: BankDetails = {
    accountNumber: (d.accountNumber ?? "").trim(),
    swift: (d.swift ?? "").trim() || undefined,
    bankName: (d.bankName ?? "").trim() || undefined,
    bankAddress: (d.bankAddress ?? "").trim() || undefined,
    holderAddress: (d.holderAddress ?? "").trim() || undefined,
    routing: (d.routing ?? "").trim() || undefined,
  };
  return encryptSecret(JSON.stringify(clean));
}

/** 加密 blob → 结构化银行信息。解密失败时抛错由调用方处理;旧的纯账号格式自动兼容。 */
export function decodeBankAccount(blob: string): BankDetails {
  const plain = decryptSecret(blob); // 解密失败会抛错
  try {
    const o = JSON.parse(plain);
    if (o && typeof o === "object" && typeof o.accountNumber === "string") return o as BankDetails;
  } catch {
    /* 旧格式:明文即账号 */
  }
  return { accountNumber: plain };
}

/** 给伙伴自己看的脱敏:只露账号后 4 位(解析失败回 ••••)。 */
export function maskBankAccount(blob: string): string {
  try {
    const d = decodeBankAccount(blob);
    return d.accountNumber ? maskTail(d.accountNumber) : "••••";
  } catch {
    return "••••";
  }
}
