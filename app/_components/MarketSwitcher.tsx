"use client";

// 头部的「界面语言」切换器。语言决定界面文案,持久化到 cookie。
// (市场/Market 选择已下放到操作区的 Target Platform 分组下拉,这里只留语言。)
import { type UiLocale } from "@backend/config/markets.js";
import { useMarket } from "@backend/i18n/provider.js";

const LOCALE_LABEL: Record<UiLocale, string> = {
  zh: "中文",
  en: "English",
  id: "Bahasa Indonesia",
  th: "ไทย",
};

// 顶导语言只提供两种:English / 中文(其余暂不展示)。
const SHOWN_LOCALES: UiLocale[] = ["en", "zh"];

export default function MarketSwitcher() {
  const { locale, setLocale } = useMarket();
  return (
    <div className="vd-switcher">
      <label className="vd-switcher-item">
        <span className="vd-switcher-cap vd-switcher-cap--icon" aria-label="Language" title="Language">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18" />
            <path d="M12 3c2.5 2.6 3.8 5.8 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.8-3.8-9S9.5 5.6 12 3z" />
          </svg>
        </span>
        <select value={locale} onChange={(e) => setLocale(e.target.value as UiLocale)}>
          {SHOWN_LOCALES.map((l) => (
            <option key={l} value={l}>{LOCALE_LABEL[l]}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
