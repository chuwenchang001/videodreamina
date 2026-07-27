"use client";

// 头部用户区:未登录显示「Log in」;已登录显示头像 + 下拉(账号中心 / 退出)。
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@backend/auth/client.js";
import { useT } from "@backend/i18n/provider.js";

export default function UserMenu({ className = "" }: { className?: string }) {
  const { user, loading, openLogin, logout } = useAuth();
  const t = useT();
  const [open, setOpen] = useState(false);

  if (loading) return <span className={`vd-user-loading ${className}`} />;

  if (!user) {
    return (
      <button type="button" className={`vd-login-btn ${className}`} onClick={openLogin}>
        {t("menu.logIn")}
      </button>
    );
  }

  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <div className={`vd-user ${className}`}>
      <button type="button" className="vd-user-btn" onClick={() => setOpen((o) => !o)} aria-label="Account">
        {user.image ? <img src={user.image} alt="" /> : <span className="vd-user-ini">{initial}</span>}
      </button>
      {open && (
        <>
          <div className="vd-user-backdrop" onClick={() => setOpen(false)} />
          <div className="vd-user-menu">
            <Link href="/account" className="vd-user-link" onClick={() => setOpen(false)}>
              {t("menu.accountBilling")}
            </Link>
            <Link href="/partner" className="vd-user-link" onClick={() => setOpen(false)}>
              {t("menu.partner")}
            </Link>
            <button type="button" className="vd-user-logout" onClick={async () => { setOpen(false); await logout(); }}>
              {t("menu.logOut")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
