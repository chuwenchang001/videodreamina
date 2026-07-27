"use client";

// 价格页占位:ads 落地页顶导 Pricing 的落点。
// 内容(套餐卡片/对比表)后续再做,这里先留白,保证导航不 404。
// 复用 ads-landing.css 的 .ah 外壳与 .ah-blank 留白样式。

import Link from "next/link";
import "../ads-landing.css";
import { useT } from "@backend/i18n/provider.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import BrandMark from "../_components/BrandMark";

export default function PricingPage() {
  const t = useT();
  return (
    <div className="ah">
      <header className="ah-header">
        <div className="ah-container ah-header-in">
          <Link href="/" className="ah-logo">
            <BrandMark size={30} />
            <span>AI Ads Studio</span>
          </Link>
          <div style={{ flex: 1 }} />
          <div className="ah-actions">
            <MarketSwitcher />
            <UserMenu />
            <Link href="/videos" className="ah-cta-top">{t("adshome.nav.startFreeTrial")}</Link>
          </div>
        </div>
      </header>

      <section className="ah-container ah-blank">
        <h1>{t("adshome.pricing.title")}</h1>
        <p>{t("adshome.pricing.subtitle")}</p>
        <Link href="/">{t("adshome.pricing.back")}</Link>
      </section>
    </div>
  );
}
