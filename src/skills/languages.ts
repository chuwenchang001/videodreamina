// 广告语种:前端选择 → 写入 run.input.language → Skill2 写台词/字幕、Skill3 指示配音语言。
// id 与前端 <select> 一一对应。label 给运营看;speak 是喂给模型的"配音语言"措辞。
export const AD_LANGUAGES = [
  { id: "zh", label: "中文", speak: "中文(普通话)" },
  { id: "en", label: "英文", speak: "英语" },
  { id: "id", label: "印尼文", speak: "印尼语" },
  { id: "th", label: "泰文", speak: "泰语" },
  { id: "vi", label: "越南语", speak: "越南语" },
  { id: "ja", label: "日文", speak: "日语" },
  { id: "ko", label: "韩文", speak: "韩语" },
  { id: "ms", label: "马来文", speak: "马来语" },
] as const;

export type AdLanguageId = (typeof AD_LANGUAGES)[number]["id"];

export function getLanguage(id?: string) {
  return AD_LANGUAGES.find((l) => l.id === id) ?? AD_LANGUAGES[0];
}

// 广告时长:只支持 15s / 30s。15s 单段一次性生成,30s 分两段(第二段在第一段上续写)。
export const AD_DURATIONS = [15, 30] as const;
export type AdDuration = (typeof AD_DURATIONS)[number];

export function normalizeDuration(v: unknown): AdDuration {
  return Number(v) === 30 ? 30 : 15;
}

// 画幅:前端选择 → 写入 run.input.aspectRatio → Skill3 以 --ratio 传给 Seedance。
// 仅放行白名单内的画幅;非法/缺省返回 null,由下游回退脚本里的 aspectRatio。
export const AD_ASPECT_RATIOS = ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"] as const;
export type AdAspectRatio = (typeof AD_ASPECT_RATIOS)[number];

export function normalizeAspectRatio(v: unknown): AdAspectRatio | null {
  return typeof v === "string" &&
    (AD_ASPECT_RATIOS as readonly string[]).includes(v)
    ? (v as AdAspectRatio)
    : null;
}
