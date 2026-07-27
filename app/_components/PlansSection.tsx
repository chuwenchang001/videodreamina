"use client";

// 账号页内联的套餐购买区(不再是弹窗)。两种模式:
//  · 未订阅:展示套餐 → 一次性购买(有效期一年,不续费),走 /api/payments/checkout。
//  · 已订阅:只能「升级」到更贵套餐,按差价付款(/api/payments/switch);当前套餐与更便宜的
//    套餐置灰(系统禁止降级)。
// 套餐说明文字随顶导语言(en/zh)切换。已统一为「中国大陆」一次性套餐与对应 Price ID,
// 不再区分中国大陆 / 国际。
import { useEffect, useState } from "react";
import { useMarket } from "@backend/i18n/provider.js";

interface Plan {
  id: string;
  name: string;
  amountMinor: number;
  currency: string;
  interval: string;
  quotas: { videos: number; images: number };
  features: { export1080p: boolean; languages: number };
  byomOnly: boolean;
  recommended: boolean;
  available: boolean; // 国际区(订阅/自动续费)是否可下单(已不再使用)
  availableCn: boolean; // 中国大陆区(一次性/有效期一年)是否可下单
}

// 已订阅时,每个套餐的可切换性与应付差价(分)
interface SwitchOption {
  planId: string;
  isCurrent: boolean;
  allowed: boolean;
  amountDue: number | null;
  remainingValue: number;
}

function fmtMoney(amountMinor: number, currency: string) {
  const v = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(v);
  } catch {
    return `${v.toFixed(2)} ${currency.toUpperCase()}`;
  }
}

export default function PlansSection({
  hasSubscription,
  currentPlan,
}: {
  hasSubscription?: boolean;
  currentPlan?: string | null;
}) {
  const { t, locale } = useMarket();
  const L = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [switchOpts, setSwitchOpts] = useState<Record<string, SwitchOption>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setErr(null);
    setSwitchOpts({});
    // 套餐目录;已订阅时再拉升级差价预览
    const reqs: Promise<void>[] = [
      fetch("/api/payments/packages", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setPlans(d.plans ?? [])),
    ];
    if (hasSubscription) {
      reqs.push(
        fetch("/api/payments/switch", { cache: "no-store" })
          .then((r) => r.json())
          .then((d) => {
            if (Array.isArray(d.options)) {
              const map: Record<string, SwitchOption> = {};
              for (const o of d.options as SwitchOption[]) map[o.planId] = o;
              setSwitchOpts(map);
            }
          })
      );
    }
    Promise.all(reqs)
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [hasSubscription]);

  // 套餐说明文字:按当前语种本地化(不再依赖服务端拼好的混排文案)。
  const featureLines = (p: Plan): string[] => {
    const lines: string[] = [
      L(`${p.quotas.videos} × 15s ad videos`, `${p.quotas.videos} 个 15 秒广告视频`),
    ];
    if (p.quotas.images > 0) lines.push(L(`${p.quotas.images} ad images`, `${p.quotas.images} 张广告图片`));
    if (p.byomOnly) lines.push(L("Bring Your Own Model (Seedance)", "自带 Seedance 模型(BYOM)"));
    if (p.features.export1080p) lines.push(L("1080P export", "1080P 导出"));
    lines.push(L("AI Product Understanding", "AI 产品理解"));
    lines.push(L("AI Creative Generation", "AI 创意生成"));
    lines.push(L(`${p.features.languages} languages`, `${p.features.languages} 种语言`));
    return lines;
  };

  // 未订阅:一次性购买(中国大陆套餐,有效期一年);已订阅:走升级差价结账。
  const act = async (planId: string) => {
    setBusyId(planId);
    setErr(null);
    try {
      const endpoint = hasSubscription ? "/api/payments/switch" : "/api/payments/checkout";
      // 新购买:统一走中国大陆一次性套餐;升级换套餐不涉及区域。
      const payload = hasSubscription ? { planId } : { planId, region: "cn" };
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (r.status === 501) throw new Error(t("plans.error.channelUnavailable"));
        if (r.status === 401) throw new Error(t("plans.error.loginRequired"));
        throw new Error(d.error || `${t("plans.error.actionFailed")} (${r.status})`);
      }
      if (!d.redirectUrl) throw new Error(t("plans.error.noRedirect"));
      window.location.href = d.redirectUrl;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusyId(null);
    }
  };

  // 渲染某套餐的按钮文案 + 是否可点
  const buttonFor = (p: Plan): { label: string; disabled: boolean } => {
    if (busyId === p.id) return { label: t("plans.button.redirecting"), disabled: true };
    if (!hasSubscription) {
      // 统一为中国大陆一次性套餐:按 availableCn 判断是否可下单
      return p.availableCn
        ? { label: t("plans.button.buy"), disabled: false }
        : { label: t("plans.button.unavailable"), disabled: true };
    }
    // 已订阅:看升级预览
    const o = switchOpts[p.id];
    if (o?.isCurrent || p.id === currentPlan) return { label: t("plans.button.current"), disabled: true };
    if (!o || !o.allowed) return { label: t("plans.button.noDowngrade"), disabled: true };
    const diff = o.amountDue != null ? fmtMoney(o.amountDue, p.currency) : "";
    return { label: `${t("plans.upgradeDiff")} ${diff}`, disabled: false };
  };

  return (
    <section className="ac-card">
      <h2 className="ac-card-title">{hasSubscription ? t("plans.title.upgrade") : t("plans.section.buyTitle")}</h2>
      <div className="ac-empty-inline" style={{ textAlign: "left", paddingBottom: 8 }}>
        {hasSubscription ? t("plans.subtitle.upgrade") : t("plans.section.buySubtitle")}
      </div>

      {loading && <div className="tu-empty">{t("plans.loading")}</div>}
      {err && <div className="ac-error">{err}</div>}

      {!loading && (
        <div className="pl-grid">
          {plans.map((p) => {
            const btn = buttonFor(p);
            return (
              <div key={p.id} className={`pl-card ${p.recommended ? "pl-card-rec" : ""}`}>
                {p.recommended && <div className="pl-badge">⭐ {t("plans.recommended")}</div>}
                <div className="pl-name">{p.name}</div>
                <div className="pl-price">
                  {fmtMoney(p.amountMinor, p.currency)}
                  <span className="pl-interval">{t("plans.perMonth")}</span>
                </div>
                {!hasSubscription && <div className="pl-valid">{t("plans.validOneYear")}</div>}
                <ul className="pl-features">
                  {featureLines(p).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={`ac-btn ${p.recommended ? "ac-btn-primary" : ""} pl-sub`}
                  disabled={btn.disabled}
                  onClick={() => act(p.id)}
                >
                  {btn.label}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
