"use client";

import { Fragment, useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";
import "./images.css";
import { PLATFORM_CATALOG, PLATFORM_GROUPS } from "@backend/config/platforms.js";
import { useMarket, useT } from "@backend/i18n/provider.js";
import { useAuth } from "@backend/auth/client.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import BrandMark from "../_components/BrandMark";
import TopNavLinks from "../_components/TopNavLinks";
import PartnerNavLink from "../_components/PartnerNavLink";
// 图片类型(Image Type):表达这张广告图的画面定位。多选,作为 imageTypes 提交;选了 promotion 会额外要原价/折扣。
// id 必须与后端 taxonomy.image_types(IMAGE_TYPE_IDS)严格一致,否则 preferredImageTypes 校验报错。
const IMAGE_TYPES = [
  { id: "hero_image", key: "images.imageType.hero" },
  { id: "benefit_image", key: "images.imageType.benefit" },
  { id: "social_proof_image", key: "images.imageType.social" },
  { id: "comparison_image", key: "images.imageType.comparison" },
  { id: "promotion_image", key: "images.imageType.promotion" },
];
const LANGS = [
  { id: "en", label: "English", cc: "us" },
  { id: "zh", label: "中文", cc: "cn" },
  { id: "id", label: "Bahasa Indonesia", cc: "id" },
  { id: "th", label: "ไทย", cc: "th" },
  { id: "vi", label: "Tiếng Việt", cc: "vn" },
  { id: "ko", label: "한국어", cc: "kr" },
  { id: "ja", label: "日本語", cc: "jp" },
  { id: "ms", label: "Bahasa Melayu", cc: "my" },
];

const STEPS: { key: string; labelKey: string; label: string; icon: string }[] = [
  { key: "product_understanding", labelKey: "images.step.productUnderstanding", label: "Understanding product", icon: "🔍" },
  { key: "audience", labelKey: "images.step.audience", label: "Analyzing audience", icon: "👥" },
  { key: "strategy", labelKey: "images.step.strategy", label: "Creative strategy", icon: "🎯" },
  { key: "prompts", labelKey: "images.step.prompts", label: "Orchestrating prompts", icon: "✍️" },
  { key: "images", labelKey: "images.step.images", label: "Generating images", icon: "🎨" },
  { key: "done", labelKey: "images.step.done", label: "Done", icon: "✅" },
];
const ORDER = STEPS.map((s) => s.key);

// 把 snake_case / 枚举 id 美化成可读标签
const pretty = (s?: string) =>
  (s ?? "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// 商品理解 + 人群理解结果(图片下方,可折叠展开)
function Understanding({ product, audience }: { product?: any; audience?: any }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!product && !audience) return null;

  const va = product?.visualAttributes ?? {};
  const vaEntries = Object.entries(va).filter(([, v]) => v != null && (!Array.isArray(v) || v.length));

  return (
    <div className="ip-understand">
      <button type="button" className={`ip-uhead ${open ? "open" : ""}`} onClick={() => setOpen((o) => !o)}>
        <span>🧠 {t("images.understanding.title")}</span>
        <span className="ip-uchev">▾</span>
      </button>

      {open && (
        <div className="ip-ubody">
          {product && (
            <div className="ip-ublock">
              <div className="ip-utitle">{t("images.understanding.product")}</div>
              {product.productSummary && <p className="ip-usum">{product.productSummary}</p>}
              {product.categoryId && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.category")}</span>
                  <span className="ip-tag">{pretty(product.categoryId)}</span>
                  {product.categoryConfidence != null && (
                    <span className="ip-uconf">{Math.round(product.categoryConfidence * 100)}% {t("images.understanding.confidence")}</span>
                  )}
                </div>
              )}
              {!!product.sellingPoints?.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.sellingPoints")}</span>
                  <ul className="ip-ulist">{product.sellingPoints.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>
                </div>
              )}
              {!!product.painPointsSolved?.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.painPointsSolved")}</span>
                  <ul className="ip-ulist">{product.painPointsSolved.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>
                </div>
              )}
              {!!vaEntries.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.visualAttributes")}</span>
                  <div>
                    {vaEntries.map(([k, v]) => (
                      <span className="ip-tag" key={k}>{pretty(k)}: {Array.isArray(v) ? v.map(pretty).join(", ") : pretty(String(v))}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {audience && (
            <div className="ip-ublock">
              <div className="ip-utitle">{t("images.understanding.audience")}</div>
              {audience.audienceId && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.primaryAudience")}</span>
                  <span className="ip-tag">{pretty(audience.audienceId)}</span>
                  {audience.audienceConfidence != null && (
                    <span className="ip-uconf">{Math.round(audience.audienceConfidence * 100)}% {t("images.understanding.confidence")}</span>
                  )}
                </div>
              )}
              {audience.audienceReasoning && <p className="ip-usum">{audience.audienceReasoning}</p>}
              {!!audience.secondaryAudiences?.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.secondary")}</span>
                  <div>{audience.secondaryAudiences.map((a: string) => <span className="ip-tag" key={a}>{pretty(a)}</span>)}</div>
                </div>
              )}
              {!!audience.triggersToLeverage?.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.triggersToLeverage")}</span>
                  <div>{audience.triggersToLeverage.map((t: string, i: number) => <span className="ip-tag" key={i}>{pretty(t)}</span>)}</div>
                </div>
              )}
              {!!audience.objectionsToDefuse?.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.objectionsToDefuse")}</span>
                  <ul className="ip-ulist">{audience.objectionsToDefuse.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>
                </div>
              )}
              {!!audience.toneRecommendation?.length && (
                <div className="ip-urow">
                  <span className="ip-ulabel">{t("images.understanding.tone")}</span>
                  <div>{audience.toneRecommendation.map((t: string, i: number) => <span className="ip-tag" key={i}>{pretty(t)}</span>)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 历史任务详情:creating 显示进度;error 显示报错;done 显示策略摘要 + 图集 + 商品/受众理解。
// 复用同一份渲染,既用于右侧 Output(实时生成),也用于 Recent Tasks 的内联展开。
function RunDetail({ data, loading }: { data: any; loading?: boolean }) {
  const t = useT();
  if (loading || !data) {
    return <div className="ip-empty" style={{ padding: "16px 0" }}>{t("images.progress")}…</div>;
  }
  const { status, stage, result, error } = data;
  const strat = result?.strategy;
  const gen = result?.images;
  const stageIdx = ORDER.indexOf(stage);

  if (status === "running") {
    return (
      <div className="ip-steps">
        {STEPS.slice(0, 5).map((s, i) => {
          const state = stageIdx > i ? "done" : stageIdx === i ? "active" : "";
          return (
            <div className={`ip-step ${state}`} key={s.key}>
              <span className="dot">{state === "done" ? "✓" : state === "active" ? <span className="ip-spin" /> : i + 1}</span>
              <span className="ip-step-ic" aria-hidden="true">{s.icon}</span>
              {t(s.labelKey)}
            </div>
          );
        })}
      </div>
    );
  }
  if (status === "error") {
    return <div className="ip-err">{error || t("images.error.generationFailed")}</div>;
  }
  // done
  return (
    <>
      <div className="ip-summary">
        <div><b>{t("images.summary.objective")}:</b> {strat?.objective} &nbsp; <b>{t("images.summary.framework")}:</b> {strat?.framework?.id}</div>
        <div style={{ marginTop: 6 }}><b>{t("images.summary.topAngles")}:</b><br />
          {(strat?.rankedAngles ?? []).slice(0, 4).map((a: any) => (
            <span className="ip-tag" key={a.angle}>{a.angle} · {a.finalScore?.toFixed?.(2)}</span>
          ))}
        </div>
        {gen && <div style={{ marginTop: 6 }}><b>{t("images.summary.generated")}:</b> {gen.okCount} {t("images.summary.ok")} / {gen.errorCount} {t("images.summary.failed")}</div>}
      </div>
      <div className="ip-gallery">
        {(gen?.images ?? []).map((im: any, i: number) =>
          im.status === "ok" ? (
            <a className="ip-shot" key={i} href={im.imageUrl} target="_blank" rel="noreferrer">
              <img src={im.imageUrl} alt="" />
              <div className="cap"><b>{im.imageType}</b> · {im.angle} · {im.ratio}</div>
            </a>
          ) : (
            <div className="ip-shot err" key={i}>⚠ {im.imageType}/{im.angle}: {im.error}</div>
          )
        )}
      </div>
      <Understanding product={result?.productUnderstanding} audience={result?.audience} />
    </>
  );
}

export default function ImagesPage() {
  const [images, setImages] = useState<{ file?: File; url: string; remoteUrl?: string }[]>([]);
  const [product, setProduct] = useState("");
  const [points, setPoints] = useState("");
  const [platform, setPlatform] = useState("");
  const [platformOpen, setPlatformOpen] = useState(false);
  const [imageTypes, setImageTypes] = useState<string[]>(["hero_image"]);
  const [origPrice, setOrigPrice] = useState("");
  const [discountPct, setDiscountPct] = useState("");
  const [lang, setLang] = useState("en");
  const promoSelected = imageTypes.includes("promotion_image");
  // 每种 Image Type 出 2 张图;数量由所选类型数派生(不再让用户手选)。
  const assetCount = Math.max(2, imageTypes.length * 2);
  const toggleImageType = (id: string) =>
    setImageTypes((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false); // 仅提交(上传+POST)这段短窗口,用于禁用按钮防重复提交
  const [everSubmitted, setEverSubmitted] = useState(false); // 提交过至少一个任务 → 按钮变 "Create another One"
  const [err, setErr] = useState<string | null>(null);
  const [stage, setStage] = useState<string>("");
  const [result, setResult] = useState<any>(null);
  const [recent, setRecent] = useState<any[]>([]);
  const [jobId, setJobId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Recent Tasks 内联展开:当前展开的任务 id + 其详情数据(在该任务卡片下方就地展示,可收起)
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedData, setExpandedData] = useState<any>(null);
  const [expandedLoading, setExpandedLoading] = useState(false);

  const loadRecent = async () => {
    try {
      const r = await fetch("/api/images/runs", { cache: "no-store" });
      const j = await r.json();
      if (r.ok) setRecent(j.runs ?? []);
    } catch {}
  };
  useEffect(() => { loadRecent(); }, []);

  // 删除一条图片历史记录(乐观更新 + 后端级联删除)
  const removeRecent = async (id: string) => {
    if (!window.confirm(t("images.confirmDelete"))) return;
    setDeletingId(id);
    try {
      const r = await fetch(`/api/images/job/${id}`, { method: "DELETE" });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || t("images.error.deleteFailed"));
      }
      setRecent((prev) => prev.filter((t) => t.id !== id));
      if (expandedId === id) { setExpandedId(null); setExpandedData(null); }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setDeletingId(null);
    }
  };

  // 点击历史任务 → 在该任务卡片下方就地展开/收起详情(不再占用右侧 Output 区)。
  const toggleRun = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      setExpandedData(null);
      return;
    }
    setExpandedId(id);
    setExpandedData(null);
    setExpandedLoading(true);
    try {
      const r = await fetch(`/api/images/job/${id}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "加载失败");
      setExpandedData(j); // { status: done|error|running, stage, result, error }
    } catch (e: any) {
      setExpandedData({ status: "error", error: e.message });
    } finally {
      setExpandedLoading(false);
    }
  };

  // 展开的任务若仍在生成,持续轮询刷新其进度;完成后刷新 Recent 列表角标。
  useEffect(() => {
    if (!expandedId || expandedData?.status !== "running") return;
    const id = expandedId;
    const iv = setInterval(async () => {
      try {
        const r = await fetch(`/api/images/job/${id}`, { cache: "no-store" });
        const j = await r.json();
        if (r.ok) {
          setExpandedData(j);
          if (j.status !== "running") loadRecent();
        }
      } catch {}
    }, 2500);
    return () => clearInterval(iv);
  }, [expandedId, expandedData?.status]);

  // 投放平台:展示全集,下拉里按 China / International 分组(见 PLATFORM_GROUPS)。
  const { market } = useMarket();
  const t = useT();
  const { ensureAuth } = useAuth();
  const selectedPlatform = PLATFORM_CATALOG.find((p) => p.id === platform);

  // 从首页 Generate Images 带过来的已填内容
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("imgBrief");
      if (!raw) return;
      const b = JSON.parse(raw);
      if (b.product) setProduct(b.product);
      if (b.points) setPoints(b.points);
      if (b.language) setLang(b.language);
      if (b.platform && PLATFORM_CATALOG.some((p) => p.id === b.platform)) setPlatform(b.platform);
      if (Array.isArray(b.imageUrls) && b.imageUrls.length) {
        setImages(b.imageUrls.map((u: string) => ({ url: u, remoteUrl: u })));
      }
      sessionStorage.removeItem("imgBrief");
    } catch {}
  }, []);

  const onPickImages = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    setImages((prev) => [...prev, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    e.target.value = "";
  };
  const removeImage = (i: number) => setImages((prev) => prev.filter((_, idx) => idx !== i));

  // 轮询任务(依赖 jobId:POST 返回后 jobId 置位 → effect 重跑 → 开始轮询)
  useEffect(() => {
    if (!busy || !jobId) return;
    const id = jobId;
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/images/job/${id}`, { cache: "no-store" });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "查询失败");
        setStage(j.stage);
        if (j.status === "done") {
          setResult(j.result);
          setBusy(false);
          loadRecent();
        } else if (j.status === "error") {
          setErr(j.error || "生成失败");
          setBusy(false);
          loadRecent();
        }
      } catch (e: any) {
        setErr(e.message);
        setBusy(false);
      }
    }, 2500);
    return () => clearInterval(t);
  }, [busy, jobId]);

  const generate = async () => {
    if (!ensureAuth()) return; // 强制登录后才能生成
    setErr(null);
    setResult(null);
    if (!product.trim()) return setErr(t("images.error.productRequired"));
    if (!platform) return setErr(t("images.error.platformRequired"));
    setJobId(null);
    setSubmitting(true);
    setBusy(true);
    setStage("queued");
    try {
      // 首张作为主图 → image-to-image 保真。已转存(remoteUrl)的直接用,否则现传。
      let productImageUrl: string | undefined;
      if (images.length) {
        const first = images[0];
        if (first.remoteUrl) {
          productImageUrl = first.remoteUrl;
        } else if (first.file) {
          const fd = new FormData();
          fd.append("file", first.file);
          const r = await fetch("/api/ads/upload", { method: "POST", body: fd });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || "图片上传失败");
          productImageUrl = j.url;
        }
      }
      const r = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product,
          features: points.split("\n").map((s) => s.trim()).filter(Boolean),
          market,
          platform,
          imageTypes,
          // 选了 promotion 且填了原价/折扣才透传促销信息
          ...(promoSelected && (origPrice.trim() || discountPct.trim())
            ? { promotion: { originalPrice: origPrice.trim(), discountPercent: Number(discountPct) || undefined } }
            : {}),
          language: lang,
          assetCount,
          productImageUrl,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "启动失败");
      setJobId(j.jobId);
      setEverSubmitted(true);
      loadRecent(); // 新任务立即出现在 Recent Tasks(creating 状态)
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    } finally {
      setSubmitting(false);
    }
  };

  const stageIdx = ORDER.indexOf(stage);
  const strat = result?.strategy;
  const gen = result?.images;

  return (
    <div className="ip">
      <header className="ip-header">
        <div className="ip-container">
          <div className="ip-header-left">
            <Link href="/" className="ip-logo" style={{ textDecoration: "none", color: "inherit" }}>
              <BrandMark /> AI Ads Studio
            </Link>
            <TopNavLinks />
          </div>
          <nav className="ip-nav">
            <PartnerNavLink />
            <MarketSwitcher />
            <UserMenu />
          </nav>
        </div>
      </header>

      <section className="ip-container ip-hero">
        <h1>{t("hero.images.title")}</h1>
        <p>{t("hero.images.subtitle")}</p>
      </section>

      <section className="ip-container ip-grid">
        {/* 操作区 */}
        <div className="ip-card">
          <div className="ip-field ip-field-img">
            <div className="ip-label">{t("images.label.productImage")} <span className="req">*</span></div>
            <div className="ip-upload">
              {images.map((img, i) => (
                <div className={`ip-thumb ${i === 0 ? "primary" : ""}`} key={i}>
                  <img src={img.url} alt="" />
                  <button type="button" className="ip-thumb-x" onClick={() => removeImage(i)}>×</button>
                </div>
              ))}
              <label className="ip-upload-add">
                <input type="file" accept="image/*" multiple onChange={onPickImages} hidden />
                <span className="plus">＋</span>
                <span>{t("images.add")}</span>
              </label>
            </div>
          </div>

          <div className="ip-row">
            <div className="ip-field">
              <div className="ip-label">{t("images.label.productDescription")} <span className="req">*</span></div>
              <textarea className="ip-textarea" value={product} onChange={(e) => setProduct(e.target.value)}
                placeholder={t("images.placeholder.productDescription")} />
            </div>

            <div className="ip-field">
              <div className="ip-label">{t("images.label.keySellingPoints")}</div>
              <textarea className="ip-textarea" value={points} onChange={(e) => setPoints(e.target.value)}
                placeholder={t("images.placeholder.onePerLine")} />
            </div>
          </div>

          <div className="ip-row ip-row-top">
          <div className="ip-field">
            <div className="ip-label">{t("images.label.targetPlatform")} <span className="req">*</span></div>
            <div className="ip-dd">
              <button type="button" className={`ip-input ip-dd-btn ${platform ? "" : "placeholder"}`} onClick={() => setPlatformOpen((o) => !o)}>
                {selectedPlatform ? (
                  <span className="ip-dd-val">{selectedPlatform.logo && <img src={`/brands/${selectedPlatform.logo}.svg`} alt="" />}{selectedPlatform.label}</span>
                ) : (<span>{t("images.selectPlatform")}</span>)}
                <span>▾</span>
              </button>
              {platformOpen && (
                <>
                  <div className="ip-dd-backdrop" onClick={() => setPlatformOpen(false)} />
                  <div className="ip-dd-menu">
                    {PLATFORM_GROUPS.map((g) => (
                      <div className="ip-dd-group" key={g.id}>
                        <div className="ip-dd-grouphead">{g.label}</div>
                        {g.platforms.map((p) => (
                          <button type="button" key={p.id} className={`ip-dd-item ${platform === p.id ? "active" : ""}`}
                            onClick={() => { setPlatform(p.id); setPlatformOpen(false); }}>
                            {p.logo && <img src={`/brands/${p.logo}.svg`} alt="" />}{p.label}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="ip-field">
            <div className="ip-label">{t("images.label.imageType")}</div>
            <div className="ip-seg">
              {IMAGE_TYPES.map((o) => (
                <button type="button" key={o.id} className={`ip-chip ${imageTypes.includes(o.id) ? "active" : ""}`} onClick={() => toggleImageType(o.id)}>{t(o.key)}</button>
              ))}
            </div>
            {promoSelected && (
              <div className="ip-promo">
                <div className="ip-promo-row">
                  <label className="ip-promo-f">
                    <span>{t("images.promo.originalPrice")}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={origPrice}
                      onChange={(e) => setOrigPrice(e.target.value)}
                      placeholder={t("images.promo.originalPricePlaceholder")}
                    />
                  </label>
                  <label className="ip-promo-f">
                    <span>{t("images.promo.discountPct")}</span>
                    <div className="ip-promo-pct">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={discountPct}
                        onChange={(e) => setDiscountPct(e.target.value)}
                        placeholder={t("images.promo.discountPctPlaceholder")}
                      />
                      <span className="ip-promo-suffix">% OFF</span>
                    </div>
                  </label>
                </div>
              </div>
            )}
          </div>
          </div>

          <div className="ip-field">
            <div className="ip-label">{t("images.label.outputLanguage")}</div>
            <div className="ip-seg">
              {LANGS.map((l) => (
                <button type="button" key={l.id} className={`ip-chip ${lang === l.id ? "active" : ""}`} onClick={() => setLang(l.id)}>
                  <img src={`/flags/${l.cc}.svg`} alt="" />{l.label}
                </button>
              ))}
            </div>
          </div>

          {err && <div className="ip-err">{err}</div>}
          <button className="ip-gen" onClick={generate} disabled={submitting}>
            {submitting
              ? t("images.generating")
              : everSubmitted || recent.length > 0
              ? `✨ ${t("images.createAnother")}`
              : `✨ ${t("images.generate")}`}
          </button>
        </div>

        {/* 右:进度 / 结果 */}
        <div className="ip-card">
          <h3>{result ? t("images.results") : busy ? t("images.progress") : t("images.output")}</h3>

          {busy && (
            <div className="ip-steps">
              {STEPS.slice(0, 5).map((s, i) => {
                const state = stageIdx > i || stage === "done" ? "done" : stageIdx === i ? "active" : "";
                return (
                  <div className={`ip-step ${state}`} key={s.key}>
                    <span className="dot">{state === "done" ? "✓" : state === "active" ? <span className="ip-spin" /> : i + 1}</span>
                    <span className="ip-step-ic" aria-hidden="true">{s.icon}</span>
                    {t(s.labelKey)}
                  </div>
                );
              })}
            </div>
          )}

          {!busy && !result && <div className="ip-empty">{t("images.empty.line1")}<br />{t("images.empty.line2")}</div>}

          {result && (
            <>
              <div className="ip-summary">
                <div><b>{t("images.summary.objective")}:</b> {strat?.objective} &nbsp; <b>{t("images.summary.framework")}:</b> {strat?.framework?.id}</div>
                <div style={{ marginTop: 6 }}><b>{t("images.summary.topAngles")}:</b><br />
                  {(strat?.rankedAngles ?? []).slice(0, 4).map((a: any) => (
                    <span className="ip-tag" key={a.angle}>{a.angle} · {a.finalScore?.toFixed?.(2)}</span>
                  ))}
                </div>
                {gen && <div style={{ marginTop: 6 }}><b>{t("images.summary.generated")}:</b> {gen.okCount} {t("images.summary.ok")} / {gen.errorCount} {t("images.summary.failed")}</div>}
              </div>

              <div className="ip-gallery">
                {(gen?.images ?? []).map((im: any, i: number) =>
                  im.status === "ok" ? (
                    <a className="ip-shot" key={i} href={im.imageUrl} target="_blank" rel="noreferrer">
                      <img src={im.imageUrl} alt="" />
                      <div className="cap"><b>{im.imageType}</b> · {im.angle} · {im.ratio}</div>
                    </a>
                  ) : (
                    <div className="ip-shot err" key={i}>⚠ {im.imageType}/{im.angle}: {im.error}</div>
                  )
                )}
              </div>

              <Understanding product={result?.productUnderstanding} audience={result?.audience} />
            </>
          )}
        </div>
      </section>

      {/* Recent tasks */}
      <section className="ip-container" style={{ paddingBottom: 60 }}>
        <div className="ip-card">
          <h3 style={{ display: "flex", justifyContent: "space-between" }}>
            <span>{t("recent.title")}</span>
            <button type="button" className="ip-refresh" onClick={loadRecent}>↻ {t("recent.refresh")}</button>
          </h3>
          {recent.length === 0 ? (
            <div className="ip-empty" style={{ padding: "24px 0" }}>{t("recent.empty")}</div>
          ) : (
            <div className="ip-recent">
              {recent.map((task) => (
                <Fragment key={task.id}>
                  <div className={`ip-ritem-wrap ${expandedId === task.id ? "open" : ""}`}>
                    <button type="button" className="ip-ritem" onClick={() => toggleRun(task.id)} title={task.product}>
                      <div className="ip-rthumb">
                        {task.thumb ? <img src={task.thumb} alt="" /> : <span className="ph">🖼</span>}
                        <span className={`ip-badge ${task.status}`}>
                          {task.status === "SUCCEEDED" ? t("images.badge.done") : task.status === "FAILED" ? t("images.badge.failed") : t("images.badge.creating")}
                        </span>
                      </div>
                      <div className="ip-rmeta">
                        <div className="ip-rtitle">{task.product || t("images.untitled")}</div>
                        <div className="ip-rsub">{task.platform || "—"} · {task.imageCount} {t("images.imgUnit")} · {new Date(task.createdAt).toLocaleString()}</div>
                      </div>
                      <span className="ip-rcaret" aria-hidden="true">{expandedId === task.id ? "▲" : "▼"}</span>
                    </button>
                    <button type="button" className="ip-rdel" aria-label={t("images.deleteTask")} title={t("common.delete")}
                      disabled={deletingId === task.id}
                      onClick={() => removeRecent(task.id)}>×</button>
                  </div>
                  {expandedId === task.id && (
                    <div className="ip-rdetail">
                      <div className="ip-rdetail-head">
                        <h4>{task.product || t("images.untitled")}</h4>
                        <button type="button" className="ip-rdetail-close" onClick={() => { setExpandedId(null); setExpandedData(null); }}>
                          {t("images.collapse")} ▲
                        </button>
                      </div>
                      <RunDetail data={expandedData} loading={expandedLoading} />
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
