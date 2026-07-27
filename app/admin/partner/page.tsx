"use client";

// 分销后台(owner 内部页,中文)。鉴权:env ADMIN_EMAILS 白名单。
// 能力:看/改佣金单价、立即结算、待打款批次(含收款信息)标记已打款、导出 CSV。
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import "../../landing.css";
import "../../account/account.css";

interface Pending {
  id: string;
  partnerEmail: string;
  amountMinor: number;
  currency: string;
  periodDate: string;
  country: string;
  method: string;
  holderName: string;
  account: string;
  swift: string;
  bankName: string;
  bankAddress: string;
  holderAddress: string;
  routing: string;
}
interface Dashboard {
  config: { perVideoMinor: number; perImageMinor: number; minPayoutMinor: number; currency: string };
  pending: Pending[];
  summary: { partnerCount: number; unsettledMinor: number; paidMinor: number };
}

const money = (cents: number) => "$" + (cents / 100).toFixed(2);

export default function AdminPartnerPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 配置(以美元显示编辑)
  const [perVideo, setPerVideo] = useState("0.20");
  const [perImage, setPerImage] = useState("0.01");
  const [minPayout, setMinPayout] = useState("20");
  const [refMap, setRefMap] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/admin/partner/dashboard", { cache: "no-store" });
      if (r.status === 403 || r.status === 401) { setForbidden(true); return; }
      if (!r.ok) throw new Error(`(${r.status})`);
      const d = (await r.json()) as Dashboard;
      setData(d);
      setPerVideo((d.config.perVideoMinor / 100).toFixed(2));
      setPerImage((d.config.perImageMinor / 100).toFixed(2));
      setMinPayout((d.config.minPayoutMinor / 100).toFixed(0));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveConfig = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/partner/config", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          perVideoMinor: Math.round(Number(perVideo) * 100),
          perImageMinor: Math.round(Number(perImage) * 100),
          minPayoutMinor: Math.round(Number(minPayout) * 100),
        }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "保存失败");
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const settle = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/partner/settle", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "结算失败");
      alert(`已生成 ${d.created} 笔打款批次,合计 ${money(d.totalMinor)}`);
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const markPaid = async (id: string) => {
    if (!window.confirm("确认这笔已线下打款?标记后佣金转为已结算。")) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/partner/mark-paid", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payoutId: id, providerRef: refMap[id] || undefined }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "操作失败");
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-container">
          <div className="lp-header-left"><Link href="/" className="lp-logo"><span>AI Ads Studio</span></Link></div>
          <nav className="lp-nav"><span style={{ color: "var(--muted)", fontSize: 13 }}>分销后台</span></nav>
        </div>
      </header>

      <main className="ac-main">
        <h1 className="ac-h1">分销后台</h1>

        {loading && <div className="ac-empty">加载中…</div>}
        {forbidden && <div className="ac-error">无权限。请在 .env 的 ADMIN_EMAILS 里加入你的登录邮箱,并确保已登录。</div>}
        {err && <div className="ac-error">{err}</div>}

        {data && (
          <>
            {/* 概况 */}
            <section className="ac-card">
              <div className="ac-stats">
                <Link href="/admin/partner/list" className="ac-stat ac-stat-link">
                  <div className="ac-stat-label">伙伴数 <span style={{ color: "var(--accent-2)" }}>查看 →</span></div>
                  <div className="ac-stat-val">{data.summary.partnerCount}</div>
                </Link>
                <div className="ac-stat ac-stat-balance"><div className="ac-stat-label">未结算(未归批)</div><div className="ac-stat-val">{money(data.summary.unsettledMinor)}</div></div>
                <div className="ac-stat"><div className="ac-stat-label">累计已打款</div><div className="ac-stat-val">{money(data.summary.paidMinor)}</div></div>
              </div>
            </section>

            {/* 佣金单价 */}
            <section className="ac-card">
              <h2 className="ac-card-title">佣金单价(美元)</h2>
              <div className="pt-form">
                <label className="pt-f"><span>每个视频</span><input className="ac-input" value={perVideo} onChange={(e) => setPerVideo(e.target.value)} /></label>
                <label className="pt-f"><span>每张图片</span><input className="ac-input" value={perImage} onChange={(e) => setPerImage(e.target.value)} /></label>
                <label className="pt-f"><span>最低结算额</span><input className="ac-input" value={minPayout} onChange={(e) => setMinPayout(e.target.value)} /></label>
              </div>
              <div className="pt-save"><button className="ac-btn ac-btn-primary" disabled={busy} onClick={saveConfig}>保存</button></div>
            </section>

            {/* 待打款批次 */}
            <section className="ac-card">
              <div className="ac-card-head">
                <h2 className="ac-card-title">待打款批次({data.pending.length})</h2>
                <div className="ac-actions">
                  <a className="ac-btn" href="/api/admin/partner/export">导出 CSV</a>
                  <button className="ac-btn ac-btn-primary" disabled={busy} onClick={settle}>立即结算</button>
                </div>
              </div>
              {data.pending.length === 0 ? (
                <div className="ac-empty-inline">暂无待打款批次。佣金 ≥ 最低结算额且伙伴已填收款账户,结算后才会出现。</div>
              ) : (
                <div className="ac-table-wrap">
                  <table className="ac-table">
                    <thead><tr>
                      <th>时间</th><th>伙伴</th><th>国家/渠道</th><th>收款人</th><th>银行信息</th>
                      <th className="ac-num">金额</th><th>流水号</th><th>操作</th>
                    </tr></thead>
                    <tbody>
                      {data.pending.map((p) => (
                        <tr key={p.id}>
                          <td className="ac-dim">{new Date(p.periodDate).toLocaleDateString("zh-CN")}</td>
                          <td>{p.partnerEmail}</td>
                          <td className="ac-dim">{p.country} / {p.method}</td>
                          <td>
                            {p.holderName || "—"}
                            {p.holderAddress && <div className="ac-dim" style={{ fontSize: 11 }}>{p.holderAddress}</div>}
                          </td>
                          <td style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 1.5 }}>
                            <div>账号:{p.account || "—"}</div>
                            <div>SWIFT:{p.swift || "—"}</div>
                            <div>银行:{p.bankName || "—"}</div>
                            {p.bankAddress && <div>行址:{p.bankAddress}</div>}
                            {p.routing && <div>其它:{p.routing}</div>}
                          </td>
                          <td className="ac-num ac-pos">{money(p.amountMinor)}</td>
                          <td><input className="ac-input" style={{ minWidth: 110, fontSize: 12, padding: "5px 8px" }} placeholder="流水号(可选)"
                            value={refMap[p.id] || ""} onChange={(e) => setRefMap((m) => ({ ...m, [p.id]: e.target.value }))} /></td>
                          <td><button className="ac-btn ac-btn-sm ac-btn-primary" disabled={busy} onClick={() => markPaid(p.id)}>标记已打款</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
