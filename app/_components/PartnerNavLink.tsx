"use client";

// 顶导「Partner」入口(放在语言切换器左边)。
// 已登录 → 直接进 /partner;未登录 → 先弹注册/登录,登录成功后自动跳 /partner。
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@backend/auth/client.js";

export default function PartnerNavLink() {
  const { user, openLogin } = useAuth();
  const router = useRouter();
  const path = usePathname() ?? "";
  // 当前在 /partner 页 → 加发光小框(与 Ads Video/Image 一致)
  const onPartner = path.startsWith("/partner");
  const cls = `vd-partner-link ${onPartner ? "vd-partner-link-on" : ""}`;
  const [pending, setPending] = useState(false);

  // 未登录时点了 Partner → 记 pending + 弹登录;登录成功(user 出现)后跳 /partner
  useEffect(() => {
    if (pending && user) {
      setPending(false);
      router.push("/partner");
    }
  }, [pending, user, router]);

  if (user) {
    return <Link href="/partner" className={cls}>Partner</Link>;
  }
  return (
    <button
      type="button"
      className={cls}
      onClick={() => {
        setPending(true);
        openLogin();
      }}
    >
      Partner
    </button>
  );
}
