"use client";

// 顶导固定的两个菜单:Ads Video → /videos,Ads Image → /images(顺序固定)。
// 全站所有页面都展示;当前所在页对应的菜单四周出现一个发光小框。
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@backend/i18n/provider.js";

export default function TopNavLinks() {
  const path = usePathname() ?? "";
  const t = useT();
  const onVideos = path.startsWith("/videos");
  const onImages = path.startsWith("/images");
  return (
    <nav className="vd-topnav">
      <Link href="/videos" className={`vd-navlink ${onVideos ? "vd-navlink-on" : ""}`}>
        {t("nav.adsVideo")}
      </Link>
      <Link href="/images" className={`vd-navlink ${onImages ? "vd-navlink-on" : ""}`}>
        {t("nav.adsImage")}
      </Link>
    </nav>
  );
}
