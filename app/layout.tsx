import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { MarketProvider } from "@backend/i18n/provider.js";
import { AuthProvider } from "@backend/auth/client.js";
import DeployRecovery from "./_components/DeployRecovery";

// 字面量(不从 "use client" 的 provider 导入,否则在服务端会变成 undefined)
const MARKET_COOKIE = "vd_market";
const LOCALE_COOKIE = "vd_locale";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "One-Click Ad Video Generator · VideoDreamina",
  description:
    "Upload a product image and a short description — AI generates a ready-to-publish ad video.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 服务端读 cookie,把 market/locale 作为初值传给 Provider,
  // 保证 SSR 首帧就用用户选定的语言(英文用户不再先闪一下中文)。
  const jar = await cookies();
  const initialMarket = jar.get(MARKET_COOKIE)?.value ?? null;
  const initialLocale = jar.get(LOCALE_COOKIE)?.value ?? null;
  return (
    <html lang={initialLocale === "zh" ? "zh" : "en"} className={inter.variable}>
      <body>
        <DeployRecovery />
        <MarketProvider initialMarket={initialMarket} initialLocale={initialLocale}>
          <AuthProvider>{children}</AuthProvider>
        </MarketProvider>
      </body>
    </html>
  );
}
