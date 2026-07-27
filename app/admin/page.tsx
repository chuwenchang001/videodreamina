"use client";

// 后台入口(owner 内部页)。鉴权由各子页/接口按 ADMIN_EMAILS 强制;此页仅做导航。
import Link from "next/link";
import "../landing.css";
import "../account/account.css";

export default function AdminHomePage() {
  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-container">
          <div className="lp-header-left"><Link href="/" className="lp-logo"><span>AI Ads Studio</span></Link></div>
          <nav className="lp-nav"><span style={{ color: "var(--muted)", fontSize: 13 }}>后台</span></nav>
        </div>
      </header>

      <main className="ac-main">
        <h1 className="ac-h1">后台</h1>
        <section className="ac-card">
          <h2 className="ac-card-title">管理工具</h2>
          <div className="ac-rows">
            <div className="ac-row">
              <span className="ac-k"><Link href="/admin/byom" className="ac-stat-link">自带模型(BYOM)→</Link></span>
              <span className="ac-v">给账号打「允许自带 Seedance 模型」标签</span>
            </div>
            <div className="ac-row">
              <span className="ac-k"><Link href="/admin/partner" className="ac-stat-link">分销后台 →</Link></span>
              <span className="ac-v">佣金单价 / 结算 / 待打款批次</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
