"use client";

// 客户端上下文:当前 market + 界面语言,持久化到 cookie(服务端路由也能读)。
// 提供 useMarket() / useT();market 决定可见平台与支付渠道,locale 决定界面文案。

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  getMarketConfig,
  isMarket,
  type Market,
  type MarketConfig,
  type UiLocale,
} from "@backend/config/markets.js";
import { translate, type MessageKey } from "./messages.js";

export const MARKET_COOKIE = "vd_market";
export const LOCALE_COOKIE = "vd_locale";

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]) : undefined;
}
function writeCookie(name: string, value: string) {
  if (typeof document === "undefined") return;
  // 1 年有效,根路径,SameSite=Lax
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}

interface MarketCtx {
  market: Market;
  config: MarketConfig;
  locale: UiLocale;
  setMarket: (m: Market) => void;
  setLocale: (l: UiLocale) => void;
  t: (key: MessageKey) => string;
}

const Ctx = createContext<MarketCtx | null>(null);

export function MarketProvider({
  children,
  initialMarket,
  initialLocale,
}: {
  children: React.ReactNode;
  initialMarket?: string | null;
  initialLocale?: string | null;
}) {
  // 初值优先用服务端传入的 cookie 值(SSR/CSR 首帧一致,避免语言闪烁),
  // 否则客户端再从 cookie 读取,最后回退默认。
  const [market, setMarketState] = useState<Market>(() => {
    if (isMarket(initialMarket)) return initialMarket;
    const c = readCookie(MARKET_COOKIE);
    return isMarket(c) ? c : getMarketConfig(null).market;
  });
  const config = useMemo(() => getMarketConfig(market), [market]);

  const [locale, setLocaleState] = useState<UiLocale>(() => {
    if (initialLocale === "en" || initialLocale === "zh") return initialLocale;
    const c = readCookie(LOCALE_COOKIE) as UiLocale | undefined;
    return c ?? getMarketConfig(readCookie(MARKET_COOKIE) ?? initialMarket ?? null).defaultLocale;
  });

  // 切换 market 时,若当前语言不在该 market 允许列表里,回落到其默认语言
  const setMarket = useCallback((m: Market) => {
    setMarketState(m);
    writeCookie(MARKET_COOKIE, m);
    const cfg = getMarketConfig(m);
    setLocaleState((cur) => {
      const next = cfg.locales.includes(cur) ? cur : cfg.defaultLocale;
      writeCookie(LOCALE_COOKIE, next);
      return next;
    });
  }, []);

  const setLocale = useCallback((l: UiLocale) => {
    setLocaleState(l);
    writeCookie(LOCALE_COOKIE, l);
  }, []);

  // 首挂载后再同步一次 cookie(避免 SSR/CSR 初值不一致)
  useEffect(() => {
    const c = readCookie(MARKET_COOKIE);
    if (isMarket(c) && c !== market) setMarketState(c);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const t = useCallback((key: MessageKey) => translate(locale, key), [locale]);

  const value = useMemo(
    () => ({ market, config, locale, setMarket, setLocale, t }),
    [market, config, locale, setMarket, setLocale, t]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMarket(): MarketCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMarket must be used within <MarketProvider>");
  return v;
}

export function useT() {
  return useMarket().t;
}
