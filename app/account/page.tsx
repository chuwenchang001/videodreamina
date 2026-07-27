"use client";

// 账号中心:基本信息 + 订阅套餐 / 配额 / 用量明细。文案随顶导语言(en/zh)切换。
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@backend/auth/client.js";
import { useMarket } from "@backend/i18n/provider.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import PlansSection from "../_components/PlansSection";
import BrandMark from "../_components/BrandMark";
import TopNavLinks from "../_components/TopNavLinks";
import PartnerNavLink from "../_components/PartnerNavLink";
import "../landing.css";
import "./account.css";

interface Usage {
  id: string;
  kind: "VIDEO" | "IMAGE";
  quantity: number;
  runId: string | null;
  imageRunId: string | null;
  description: string | null;
  createdAt: string;
}

interface Quota {
  limit: number;
  used: number;
  remaining: number;
}

interface Subscription {
  plan: string;
  planName: string;
  status: "ACTIVE" | "PAST_DUE" | "CANCELED" | "INCOMPLETE";
  usable: boolean;
  periodStart: string;
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
  manageable: boolean;
  features: { export1080p: boolean; languages: number };
  quotas: { videos: Quota; images: Quota };
}

interface SubData {
  user: { email: string; name: string | null; image: string | null; createdAt: string; emailVerified: boolean } | null;
  subscription: Subscription | null;
  freeTrial: { videos: Quota; images: Quota };
  usage: Usage[];
}

const STATUS_KEY: Record<Subscription["status"], string> = {
  ACTIVE: "account.status.active",
  PAST_DUE: "account.status.pastDue",
  CANCELED: "account.status.canceled",
  INCOMPLETE: "account.status.incomplete",
};

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

export default function AccountPage() {
  const { user, loading: authLoading, openLogin, refresh } = useAuth();
  const { t, locale } = useMarket();
  const [data, setData] = useState<SubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);

  // 自带模型(BYOM):仅被打标签的账号可见可填
  const [byom, setByom] = useState<{ enabled: boolean; modelId: string | null; hasKey: boolean } | null>(null);
  const [byomModel, setByomModel] = useState("");
  const [byomKey, setByomKey] = useState("");
  const [byomBusy, setByomBusy] = useState(false);
  const [byomMsg, setByomMsg] = useState<string | null>(null);
  const L = (en: string, zh: string) => (locale === "zh" ? zh : en);

  // 昵称编辑
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);

  const dl = locale === "zh" ? "zh-CN" : "en-US";
  const fmtDate = (s: string) =>
    new Date(s).toLocaleString(dl, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const fmtDay = (s: string) =>
    new Date(s).toLocaleDateString(dl, { year: "numeric", month: "2-digit", day: "2-digit" });

  const QuotaBar = ({ label, q }: { label: string; q: Quota }) => {
    const pct = q.limit > 0 ? Math.min(100, Math.round((q.used / q.limit) * 100)) : 0;
    const low = q.remaining === 0;
    return (
      <div className="ac-quota">
        <div className="ac-quota-head">
          <span className="ac-quota-label">{label}</span>
          <span className={`ac-quota-num ${low ? "ac-quota-low" : ""}`}>
            {t("account.left")} <b>{fmt(q.remaining)}</b> / {fmt(q.limit)}
          </span>
        </div>
        <div className="ac-quota-track">
          <div className={`ac-quota-fill ${low ? "ac-quota-fill-low" : ""}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  };

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/subscription", { cache: "no-store" });
      if (r.status === 401) {
        setErr(t("account.loginToView"));
        setData(null);
        return;
      }
      if (!r.ok) throw new Error(`${t("account.loadFailed")} (${r.status})`);
      setData(await r.json());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadByom = useCallback(async () => {
    try {
      const r = await fetch("/api/account/byom", { cache: "no-store" });
      if (r.ok) {
        const d = await r.json();
        setByom(d);
        setByomModel(d.modelId || "");
      }
    } catch { /* 静默:非 BYOM 账号不展示该区块 */ }
  }, []);

  const saveByom = async () => {
    setByomBusy(true);
    setByomMsg(null);
    try {
      const r = await fetch("/api/account/byom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: byomModel, apiKey: byomKey }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || L("Save failed", "保存失败"));
      setByom({ enabled: d.enabled, modelId: d.modelId, hasKey: d.hasKey });
      setByomKey("");
      setByomMsg(L("Saved.", "已保存。"));
    } catch (e) {
      setByomMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setByomBusy(false);
    }
  };

  useEffect(() => {
    if (!authLoading && user) { load(); loadByom(); }
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, load, loadByom]);

  // 从 Stripe 收银台跳回:?status=success|cancel。
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("status");
    if (status === "success") {
      setNotice(t("account.notice.success"));
      const t1 = setTimeout(() => load(), 2500);
      const t2 = setTimeout(() => load(), 6000);
      window.history.replaceState(null, "", "/account");
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    if (status === "cancel") {
      setNotice(t("account.notice.cancel"));
      window.history.replaceState(null, "", "/account");
    }
  }, [load, t]);

  const openPortal = async () => {
    setPortalBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/payments/portal", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.url) throw new Error(d.error || "Portal unavailable");
      window.location.href = d.url;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPortalBusy(false);
    }
  };

  const startEditName = () => {
    setNameInput(data?.user?.name || "");
    setEditingName(true);
  };
  const saveName = async () => {
    setSavingName(true);
    try {
      const r = await fetch("/api/auth/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameInput }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error || "Save failed");
      }
      setEditingName(false);
      await load();
      await refresh(); // 同步顶部头像/昵称
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingName(false);
    }
  };

  const sub = data?.subscription ?? null;

  return (
    <div className="lp">
      {/* ── Header ── */}
      <header className="lp-header">
        <div className="lp-container">
          <div className="lp-header-left">
            <Link href="/" className="lp-logo">
              <BrandMark />
              <span>AI Ads Studio</span>
            </Link>
            <TopNavLinks />
          </div>
          <nav className="lp-nav">
            <PartnerNavLink />
            <MarketSwitcher />
            <UserMenu />
          </nav>
        </div>
      </header>

      <main className="ac-main">
        <h1 className="ac-h1">{t("account.title")}</h1>

        {notice && <div className="ac-notice">{notice}</div>}

        {(authLoading || loading) && <div className="ac-empty">{t("account.loading")}</div>}

        {!authLoading && !user && (
          <div className="ac-empty">
            <p>{t("account.loginToView")}</p>
            <button type="button" className="ac-btn ac-btn-primary" onClick={openLogin}>{t("account.loginBtn")}</button>
          </div>
        )}

        {err && user && <div className="ac-error">{err}</div>}

        {data && data.user && (
          <>
            {/* ── 基本信息 ── */}
            <section className="ac-card">
              <h2 className="ac-card-title">{t("account.profile")}</h2>
              <div className="ac-profile">
                <button
                  type="button"
                  className="ac-avatar ac-avatar-edit"
                  onClick={startEditName}
                  title={t("account.editName")}
                >
                  {data.user.image ? (
                    <img src={data.user.image} alt="" />
                  ) : (
                    <span>{(data.user.name || data.user.email || "?").trim().charAt(0).toUpperCase()}</span>
                  )}
                  <span className="ac-avatar-pen" aria-hidden="true">✎</span>
                </button>
                <div className="ac-profile-info">
                  {editingName ? (
                    <div className="ac-name-edit">
                      <input
                        className="ac-input"
                        value={nameInput}
                        maxLength={40}
                        autoFocus
                        placeholder={t("account.nicknamePh")}
                        onChange={(e) => setNameInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") saveName(); if (e.key === "Escape") setEditingName(false); }}
                      />
                      <button type="button" className="ac-btn ac-btn-primary ac-btn-sm" disabled={savingName} onClick={saveName}>
                        {savingName ? "…" : t("common.save")}
                      </button>
                      <button type="button" className="ac-btn ac-btn-sm" onClick={() => setEditingName(false)}>{t("common.cancel")}</button>
                    </div>
                  ) : (
                    <div className="ac-name" onClick={startEditName} style={{ cursor: "pointer" }} title={t("account.editName")}>
                      {data.user.name || t("account.noName")}
                    </div>
                  )}
                  <div className="ac-rows">
                    <div className="ac-row"><span className="ac-k">{t("account.email")}</span><span className="ac-v">{data.user.email}{data.user.emailVerified && <span className="ac-badge ac-badge-ok">{t("account.verified")}</span>}</span></div>
                    <div className="ac-row"><span className="ac-k">{t("account.joined")}</span><span className="ac-v">{fmtDate(data.user.createdAt)}</span></div>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 套餐购买(内联,基本信息下方,打开即见)── */}
            <PlansSection hasSubscription={!!sub?.usable} currentPlan={sub?.plan ?? null} />

            {/* ── 订阅 / 配额 ── */}
            <section className="ac-card">
              <div className="ac-card-head">
                <h2 className="ac-card-title">{t("account.subscription")}</h2>
                <div className="ac-actions">
                  {sub?.manageable && (
                    <button type="button" className="ac-btn" disabled={portalBusy} onClick={openPortal}>
                      {portalBusy ? t("account.opening") : t("account.manage")}
                    </button>
                  )}
                </div>
              </div>

              {!sub ? (
                <>
                  <div className="ac-empty-inline" style={{ textAlign: "left", paddingBottom: 8 }}>
                    {t("account.freeTrialNote")}
                  </div>
                  {data.freeTrial && (
                    <div className="ac-quotas">
                      <QuotaBar label={t("account.freeVideos")} q={data.freeTrial.videos} />
                      <QuotaBar label={t("account.freeImages")} q={data.freeTrial.images} />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="ac-sub-head">
                    <div className="ac-sub-plan">
                      {sub.planName}
                      <span className={`ac-badge ac-sub-status ac-sub-${sub.status.toLowerCase()}`}>
                        {t(STATUS_KEY[sub.status])}
                      </span>
                    </div>
                    <div className="ac-sub-period">
                      {sub.cancelAtPeriodEnd ? t("account.cancelsAt") : t("account.renews")}{" "}
                      {fmtDay(sub.periodEnd)}
                    </div>
                  </div>
                  {!sub.usable && (
                    <div className="ac-stat-warn">{t("account.inactiveWarn")}</div>
                  )}
                  <div className="ac-quotas">
                    <QuotaBar label={t("account.quotaVideos")} q={sub.quotas.videos} />
                    <QuotaBar label={t("account.quotaImages")} q={sub.quotas.images} />
                  </div>
                </>
              )}
            </section>

            {/* ── 自带模型(BYOM):仅被打标签的账号显示 ── */}
            {byom?.enabled && (
              <section className="ac-card">
                <h2 className="ac-card-title">{L("Bring Your Own Model", "自带模型(BYOM)")}</h2>
                <div className="ac-empty-inline" style={{ textAlign: "left", paddingBottom: 10 }}>
                  {L(
                    "Use your own Seedance model for video generation. Only Seedance models are supported. Your API key is encrypted and used only for your own video tasks.",
                    "用你自己的 Seedance 模型生成视频。仅支持 Seedance 模型;你的 API Key 加密存储,且只用于你自己账号的视频任务。"
                  )}
                </div>
                <div className="pt-form">
                  <label className="pt-f" style={{ flex: 1 }}>
                    <span>{L("Seedance Model ID", "Seedance Model ID")}</span>
                    <input className="ac-input" value={byomModel} placeholder="seedance-..."
                      onChange={(e) => setByomModel(e.target.value)} />
                  </label>
                  <label className="pt-f" style={{ flex: 1 }}>
                    <span>{L("API Key", "API Key")} {byom.hasKey && <span className="ac-badge ac-badge-ok">{L("configured", "已配置")}</span>}</span>
                    <input className="ac-input" type="password" value={byomKey}
                      placeholder={byom.hasKey ? L("(leave blank to keep current)", "(留空则保持不变)") : "sk-..."}
                      onChange={(e) => setByomKey(e.target.value)} />
                  </label>
                </div>
                <div className="pt-save" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <button className="ac-btn ac-btn-primary" disabled={byomBusy || !byomModel.trim() || (!byom.hasKey && !byomKey.trim())} onClick={saveByom}>
                    {byomBusy ? "…" : t("common.save")}
                  </button>
                  {byomMsg && <span className="ac-dim" style={{ fontSize: 13 }}>{byomMsg}</span>}
                </div>
              </section>
            )}

            {/* ── 用量明细(不含任务列)── */}
            <section className="ac-card">
              <h2 className="ac-card-title">{t("account.usage")}</h2>
              {data.usage.length === 0 ? (
                <div className="ac-empty-inline">{t("account.noRecords")}</div>
              ) : (
                <div className="ac-table-wrap">
                  <table className="ac-table">
                    <thead>
                      <tr>
                        <th>{t("account.colTime")}</th>
                        <th>{t("account.colType")}</th>
                        <th>{t("account.colDesc")}</th>
                        <th className="ac-num">{t("account.colCounted")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.usage.map((u) => {
                        const isVideo = u.kind === "VIDEO";
                        return (
                          <tr key={u.id}>
                            <td className="ac-dim">{fmtDate(u.createdAt)}</td>
                            <td><span className="ac-tag ac-tag-out">{isVideo ? t("account.video") : t("account.image")}</span></td>
                            <td>{u.description || "—"}</td>
                            <td className="ac-num">{fmt(u.quantity)} {isVideo ? t("account.unitVideo") : t("account.unitImage")}</td>
                          </tr>
                        );
                      })}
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
