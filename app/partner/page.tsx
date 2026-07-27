"use client";

// 分销伙伴工作台:开通分销、专属链接 + 二维码、佣金统计与明细、收款账户、打款记录。
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@backend/auth/client.js";
import { useMarket } from "@backend/i18n/provider.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import BrandMark from "../_components/BrandMark";
import TopNavLinks from "../_components/TopNavLinks";
import PartnerNavLink from "../_components/PartnerNavLink";
import "../landing.css";
import "../account/account.css";

const COUNTRIES = ["th", "sg", "vn", "id", "cn", "ph", "jp", "kr"];
// 本期仅支持银行打款(每月一次,线下转账);其它渠道暂不开放。
const METHODS = ["bank"];

interface Evt {
  id: string;
  kind: "VIDEO" | "IMAGE";
  count: number;
  commissionMinor: number;
  status: "PAYABLE" | "PAID";
  runId: string | null;
  imageRunId: string | null;
  createdAt: string;
  customer: string;
}
interface Payout {
  id: string;
  periodDate: string;
  amountMinor: number;
  status: "PENDING" | "PAID" | "FAILED";
  method: string | null;
  paidAt: string | null;
}
interface Overview {
  isPartner: boolean;
  referralCode?: string;
  referralUrl?: string;
  stats?: { referredCount: number; payingCount: number; videos: number; images: number; payableMinor: number; paidMinor: number };
  events?: Evt[];
  payoutAccount?: {
    country: string;
    method: string;
    holderName: string | null;
    status: string;
    accountMasked: string;
    bank?: { swift: string; bankName: string; bankAddress: string; holderAddress: string; routing: string } | null;
  } | null;
  payouts?: Payout[];
}

const money = (cents: number) => "$" + (cents / 100).toFixed(2);

export default function PartnerPage() {
  const { user, loading: authLoading, openLogin } = useAuth();
  const { t, locale } = useMarket();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [copied, setCopied] = useState(false);

  // 收款账户表单(银行打款所需的完整信息)
  const [country, setCountry] = useState("th");
  const [method, setMethod] = useState("bank");
  const [accountNumber, setAccountNumber] = useState("");
  const [swift, setSwift] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAddress, setBankAddress] = useState("");
  const [holderName, setHolderName] = useState("");
  const [holderAddress, setHolderAddress] = useState("");
  const [routing, setRouting] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  const fmtDate = (s: string) =>
    new Date(s).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/partner/overview", { cache: "no-store" });
      if (r.status === 401) { setData(null); return; }
      if (!r.ok) throw new Error(`(${r.status})`);
      const d = (await r.json()) as Overview;
      setData(d);
      if (d.payoutAccount) {
        setCountry(d.payoutAccount.country);
        setMethod(d.payoutAccount.method);
        setHolderName(d.payoutAccount.holderName ?? "");
        // 非敏感字段预填(账号出于安全不回填,需重新输入)
        const b = d.payoutAccount.bank;
        if (b) {
          setSwift(b.swift ?? "");
          setBankName(b.bankName ?? "");
          setBankAddress(b.bankAddress ?? "");
          setHolderAddress(b.holderAddress ?? "");
          setRouting(b.routing ?? "");
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) load();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, load]);

  const enroll = async () => {
    setEnrolling(true);
    setErr(null);
    try {
      const r = await fetch("/api/partner/enroll", { method: "POST" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "failed");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setEnrolling(false);
    }
  };

  const copyLink = async () => {
    if (!data?.referralUrl) return;
    try {
      await navigator.clipboard.writeText(data.referralUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const saveAccount = async () => {
    setSaving(true);
    setErr(null);
    setSavedMsg(false);
    try {
      const r = await fetch("/api/partner/payout-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, method, accountNumber, swift, bankName, bankAddress, holderName, holderAddress, routing }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "failed");
      setAccountNumber("");
      setSavedMsg(true);
      await load();
      setTimeout(() => setSavedMsg(false), 2000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const s = data?.stats;

  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-container">
          <div className="lp-header-left">
            <Link href="/" className="lp-logo"><BrandMark /><span>AI Ads Studio</span></Link>
            <TopNavLinks />
          </div>
          <nav className="lp-nav"><PartnerNavLink /><MarketSwitcher /><UserMenu /></nav>
        </div>
      </header>

      <main className="ac-main">
        <h1 className="ac-h1">{t("partner.title")}</h1>

        {(authLoading || loading) && <div className="ac-empty">{t("partner.loading")}</div>}

        {!authLoading && !user && (
          <div className="ac-empty">
            <p>{t("partner.loginPrompt")}</p>
            <button type="button" className="ac-btn ac-btn-primary" onClick={openLogin}>{t("partner.login")}</button>
          </div>
        )}

        {err && user && <div className="ac-error">{err}</div>}

        {/* 未开通 → 开通入口 */}
        {data && !data.isPartner && (
          <section className="ac-card">
            <h2 className="ac-card-title">{t("partner.cta.title")}</h2>
            <p style={{ color: "var(--muted)", margin: "0 0 18px", lineHeight: 1.6 }}>{t("partner.cta.desc")}</p>
            <button type="button" className="ac-btn ac-btn-primary" disabled={enrolling} onClick={enroll}>
              {enrolling ? t("partner.cta.enrolling") : t("partner.cta.enroll")}
            </button>
          </section>
        )}

        {/* 已开通 → 工作台 */}
        {data && data.isPartner && s && (
          <>
            {/* 专属链接 */}
            <section className="ac-card">
              <h2 className="ac-card-title">{t("partner.link.title")}</h2>
              <div className="pt-link">
                <div className="pt-link-main">
                  <input className="ac-input pt-link-input" readOnly value={data.referralUrl ?? ""} onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" className="ac-btn ac-btn-primary" onClick={copyLink}>
                    {copied ? t("partner.link.copied") : t("partner.link.copy")}
                  </button>
                </div>
                {data.referralUrl && (
                  <img
                    className="pt-qr"
                    alt="QR"
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&margin=8&data=${encodeURIComponent(data.referralUrl)}`}
                  />
                )}
              </div>
              <p className="pt-hint">{t("partner.link.hint")}</p>
            </section>

            {/* 统计 */}
            <section className="ac-card">
              <div className="ac-stats pt-stats">
                <div className="ac-stat"><div className="ac-stat-label">{t("partner.stat.referred")}</div><div className="ac-stat-val">{s.referredCount}</div></div>
                <div className="ac-stat"><div className="ac-stat-label">{t("partner.stat.paying")}</div><div className="ac-stat-val">{s.payingCount}</div></div>
                <div className="ac-stat"><div className="ac-stat-label">{t("partner.stat.videos")}</div><div className="ac-stat-val">{s.videos}</div></div>
                <div className="ac-stat"><div className="ac-stat-label">{t("partner.stat.images")}</div><div className="ac-stat-val">{s.images}</div></div>
                <div className="ac-stat ac-stat-balance"><div className="ac-stat-label">{t("partner.stat.payable")}</div><div className="ac-stat-val">{money(s.payableMinor)}</div></div>
                <div className="ac-stat"><div className="ac-stat-label">{t("partner.stat.paid")}</div><div className="ac-stat-val">{money(s.paidMinor)}</div></div>
              </div>
            </section>

            {/* 收款账户 */}
            <section className="ac-card">
              <h2 className="ac-card-title">{t("partner.account.title")}</h2>
              <div className="ac-notice" style={{ marginBottom: 14 }}>{t("partner.account.payoutNote")}</div>
              {data.payoutAccount && (
                <div className="pt-acct-current">
                  {t("partner.account.current")}: <b>{t(`partner.country.${data.payoutAccount.country}`)}</b> · {t(`partner.method.${data.payoutAccount.method}`)} · {data.payoutAccount.accountMasked}
                </div>
              )}
              <div className="pt-form">
                <label className="pt-f"><span>{t("partner.account.country")}</span>
                  <select className="ac-input" value={country} onChange={(e) => setCountry(e.target.value)}>
                    {COUNTRIES.map((c) => <option key={c} value={c}>{t(`partner.country.${c}`)}</option>)}
                  </select>
                </label>
                <label className="pt-f"><span>{t("partner.account.method")}</span>
                  <select className="ac-input" value={method} onChange={(e) => setMethod(e.target.value)}>
                    {METHODS.map((m) => <option key={m} value={m}>{t(`partner.method.${m}`)}</option>)}
                  </select>
                </label>
                <label className="pt-f"><span>{t("partner.account.holder")} *</span>
                  <input className="ac-input" value={holderName} placeholder={t("partner.account.holderPh")} onChange={(e) => setHolderName(e.target.value)} />
                </label>
                <label className="pt-f"><span>{t("partner.account.number")} *</span>
                  <input className="ac-input" value={accountNumber} placeholder={t("partner.account.placeholder")} onChange={(e) => setAccountNumber(e.target.value)} />
                </label>
                <label className="pt-f"><span>{t("partner.account.swift")} *</span>
                  <input className="ac-input" value={swift} placeholder="e.g. BKKBTHBK" onChange={(e) => setSwift(e.target.value)} />
                </label>
                <label className="pt-f"><span>{t("partner.account.bankName")} *</span>
                  <input className="ac-input" value={bankName} placeholder={t("partner.account.bankNamePh")} onChange={(e) => setBankName(e.target.value)} />
                </label>
                <label className="pt-f"><span>{t("partner.account.bankAddress")}</span>
                  <input className="ac-input" value={bankAddress} placeholder={t("partner.account.optional")} onChange={(e) => setBankAddress(e.target.value)} />
                </label>
                <label className="pt-f"><span>{t("partner.account.holderAddress")}</span>
                  <input className="ac-input" value={holderAddress} placeholder={t("partner.account.optional")} onChange={(e) => setHolderAddress(e.target.value)} />
                </label>
                <label className="pt-f"><span>{t("partner.account.routing")}</span>
                  <input className="ac-input" value={routing} placeholder={t("partner.account.routingPh")} onChange={(e) => setRouting(e.target.value)} />
                </label>
              </div>
              <div className="pt-save">
                <button
                  type="button"
                  className="ac-btn ac-btn-primary"
                  disabled={saving || accountNumber.trim().length < 4 || swift.trim().length < 6 || bankName.trim().length < 2 || holderName.trim().length < 1}
                  onClick={saveAccount}
                >
                  {saving ? t("partner.account.saving") : savedMsg ? t("partner.account.saved") : t("partner.account.save")}
                </button>
                <span className="pt-hint">{t("partner.account.hint")}</span>
              </div>
            </section>

            {/* 佣金明细 */}
            <section className="ac-card">
              <h2 className="ac-card-title">{t("partner.ledger.title")}</h2>
              {(!data.events || data.events.length === 0) ? (
                <div className="ac-empty-inline">{t("partner.ledger.empty")}</div>
              ) : (
                <div className="ac-table-wrap">
                  <table className="ac-table">
                    <thead><tr>
                      <th>{t("partner.col.time")}</th><th>{t("partner.col.customer")}</th><th>{t("partner.col.type")}</th>
                      <th className="ac-num">{t("partner.col.count")}</th><th className="ac-num">{t("partner.col.amount")}</th>
                      <th>{t("partner.col.task")}</th><th>{t("partner.col.status")}</th>
                    </tr></thead>
                    <tbody>
                      {data.events.map((e) => {
                        const href = e.runId ? `/videos?run=${e.runId}` : e.imageRunId ? `/images?run=${e.imageRunId}` : null;
                        const id = e.runId || e.imageRunId;
                        return (
                          <tr key={e.id}>
                            <td className="ac-dim">{fmtDate(e.createdAt)}</td>
                            <td>{e.customer}</td>
                            <td><span className="ac-tag ac-tag-out">{e.kind === "VIDEO" ? t("partner.kind.video") : t("partner.kind.image")}</span></td>
                            <td className="ac-num">{e.count}</td>
                            <td className="ac-num ac-pos">{money(e.commissionMinor)}</td>
                            <td>{href && id ? <Link href={href} className="ac-link">{id.slice(0, 8)}…</Link> : "—"}</td>
                            <td><span className="ac-tag">{t(`partner.cstatus.${e.status}`)}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 打款记录 */}
            <section className="ac-card">
              <h2 className="ac-card-title">{t("partner.payouts.title")}</h2>
              {(!data.payouts || data.payouts.length === 0) ? (
                <div className="ac-empty-inline">{t("partner.payouts.empty")}</div>
              ) : (
                <div className="ac-table-wrap">
                  <table className="ac-table">
                    <thead><tr><th>{t("partner.col.time")}</th><th className="ac-num">{t("partner.col.amount")}</th><th>{t("partner.col.status")}</th></tr></thead>
                    <tbody>
                      {data.payouts.map((p) => (
                        <tr key={p.id}>
                          <td className="ac-dim">{fmtDate(p.periodDate)}</td>
                          <td className="ac-num">{money(p.amountMinor)}</td>
                          <td><span className="ac-tag">{t(`partner.pstatus.${p.status}`)}</span></td>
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
