"use client";

// 分销后台 - 伙伴列表(从「伙伴数」点进来)。展示邮箱、注册时间、开通时间、邀请码、推荐数、累计佣金。
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import "../../../landing.css";
import "../../../account/account.css";

interface Partner {
  email: string;
  createdAt: string;
  partnerSince: string | null;
  referralCode: string | null;
  referredCount: number;
  commissionMinor: number;
}

const money = (cents: number) => "$" + (cents / 100).toFixed(2);
const fmt = (s: string | null) =>
  s ? new Date(s).toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export default function AdminPartnerListPage() {
  const [rows, setRows] = useState<Partner[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/admin/partner/partners", { cache: "no-store" });
      if (r.status === 403 || r.status === 401) { setForbidden(true); return; }
      if (!r.ok) throw new Error(`(${r.status})`);
      setRows((await r.json()).partners ?? []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-container">
          <div className="lp-header-left"><Link href="/" className="lp-logo"><span>AI Ads Studio</span></Link></div>
          <nav className="lp-nav"><span style={{ color: "var(--muted)", fontSize: 13 }}>分销后台</span></nav>
        </div>
      </header>

      <main className="ac-main">
        <h1 className="ac-h1">
          <Link href="/admin/partner" className="ac-link" style={{ fontSize: 14, fontWeight: 400 }}>← 返回后台</Link>
          <div>伙伴列表{rows ? `(${rows.length})` : ""}</div>
        </h1>

        {loading && <div className="ac-empty">加载中…</div>}
        {forbidden && <div className="ac-error">无权限。请用 ADMIN_EMAILS 白名单里的邮箱登录。</div>}
        {err && <div className="ac-error">{err}</div>}

        {rows && (
          <section className="ac-card">
            {rows.length === 0 ? (
              <div className="ac-empty-inline">暂无分销伙伴。</div>
            ) : (
              <div className="ac-table-wrap">
                <table className="ac-table">
                  <thead><tr>
                    <th>邮箱</th><th>注册时间</th><th>开通分销时间</th><th>邀请码</th>
                    <th className="ac-num">推荐数</th><th className="ac-num">累计佣金</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.email}>
                        <td>{p.email}</td>
                        <td className="ac-dim">{fmt(p.createdAt)}</td>
                        <td className="ac-dim">{fmt(p.partnerSince)}</td>
                        <td style={{ fontFamily: "monospace", fontSize: 12 }}>{p.referralCode || "—"}</td>
                        <td className="ac-num">{p.referredCount}</td>
                        <td className="ac-num ac-pos">{money(p.commissionMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
