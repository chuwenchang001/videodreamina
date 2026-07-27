"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import "../images/images.css";
import "./videos.css";
import { PLATFORM_CATALOG, PLATFORM_GROUPS } from "@backend/config/platforms.js";
import { useMarket, useT } from "@backend/i18n/provider.js";
import { useAuth } from "@backend/auth/client.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import BrandMark from "../_components/BrandMark";
import TopNavLinks from "../_components/TopNavLinks";
import PartnerNavLink from "../_components/PartnerNavLink";
const VIDEO_TYPES = [
  { id: "spoken_grass", key: "videos.videoType.spokenGrass", label: "Talking-head promo", icon: "🎤" },
  { id: "narrative_short", key: "videos.videoType.narrativeShort", label: "Short narrative", icon: "📖" },
  { id: "funny_drama", key: "videos.videoType.funnyDrama", label: "Funny drama", icon: "😂" },
  { id: "product_review", key: "videos.videoType.productReview", label: "Product review", icon: "⭐" },
  { id: "unboxing", key: "videos.videoType.unboxing", label: "Unboxing", icon: "📦" },
  { id: "comparison_experiment", key: "videos.videoType.comparisonExperiment", label: "Comparison test", icon: "⚖️" },
  { id: "kol_recommend", key: "videos.videoType.kolRecommend", label: "KOL recommendation", icon: "📣" },
];
const LANGUAGES = [
  { id: "en", label: "English", cc: "us" },
  { id: "zh", label: "中文", cc: "cn" },
  { id: "id", label: "Bahasa Indonesia", cc: "id" },
  { id: "th", label: "ไทย", cc: "th" },
  { id: "vi", label: "Tiếng Việt", cc: "vn" },
  { id: "ko", label: "한국어", cc: "kr" },
  { id: "ja", label: "日本語", cc: "jp" },
  { id: "ms", label: "Bahasa Melayu", cc: "my" },
];
const DURATIONS = [
  { id: 15, label: "15s" },
  { id: 30, label: "30s" },
];

// 画幅:id 为空串 = 自动(不传 aspectRatio,由脚本决策);其余值须落在后端白名单内。
const ASPECT_RATIOS: { id: string; label?: string; labelKey?: string }[] = [
  { id: "", labelKey: "videos.aspect.auto" },
  { id: "9:16", label: "9:16" },
  { id: "16:9", label: "16:9" },
  { id: "1:1", label: "1:1" },
];

type Phase = "form" | "understanding" | "review" | "producing" | "done" | "error";

const PLATFORM_LABEL: Record<string, string> = Object.fromEntries(PLATFORM_CATALOG.map((p) => [p.id, p.label]));
const VIDEO_TYPE_KEY: Record<string, string> = Object.fromEntries(VIDEO_TYPES.map((v) => [v.id, v.key]));

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

// ── Pipeline → 带形象 icon 的友好进度 ──────────────────────────────────
type StepInfo = { skillName: string; status: string };

const PROGRESS_STAGES: { skill: string; icon: string; labelKey: string; captionKey: string }[] = [
  { skill: "PRODUCT_UNDERSTANDING", icon: "🔍", labelKey: "videos.stage.understanding.label", captionKey: "videos.stage.understanding.caption" },
  { skill: "CREATIVE", icon: "🎬", labelKey: "videos.stage.creative.label", captionKey: "videos.stage.creative.caption" },
  { skill: "VIDEO_GENERATION", icon: "✨", labelKey: "videos.stage.video.label", captionKey: "videos.stage.video.caption" },
];

type StageState = "pending" | "active" | "done" | "failed";
const stageState = (steps: StepInfo[], skill: string): StageState => {
  const s = steps.find((x) => x.skillName === skill)?.status;
  if (s === "SUCCEEDED") return "done";
  if (s === "RUNNING") return "active";
  if (s === "FAILED") return "failed";
  return "pending";
};

const progressHeadlineKey = (steps: StepInfo[]): string => {
  const st = (n: string) => steps.find((s) => s.skillName === n)?.status;
  if (st("VIDEO_GENERATION") === "RUNNING") return "videos.headline.videoRunning";
  if (st("VIDEO_GENERATION") === "SUCCEEDED") return "videos.headline.videoDone";
  if (st("CREATIVE") === "RUNNING") return "videos.headline.creativeRunning";
  if (st("CREATIVE") === "SUCCEEDED") return "videos.headline.creativeDone";
  if (st("PRODUCT_UNDERSTANDING") === "RUNNING") return "videos.headline.understandingRunning";
  if (st("PRODUCT_UNDERSTANDING") === "SUCCEEDED") return "videos.headline.understandingDone";
  return "videos.headline.start";
};

function ProgressSteps({ steps }: { steps: StepInfo[] }) {
  const t = useT();
  return (
    <>
      <div className="ip-vhead">
        <span className="ip-spin" />
        {t(progressHeadlineKey(steps))}
      </div>
      <div className="ip-vsteps">
        {PROGRESS_STAGES.map((stage) => {
          const state = stageState(steps, stage.skill);
          return (
            <div className={`ip-vstep ${state}`} key={stage.skill}>
              <div className="ip-vstep-ic">{state === "failed" ? "⚠️" : stage.icon}</div>
              <div className="ip-vstep-txt">
                <div className="ip-vstep-label">{t(stage.labelKey)}</div>
                <div className="ip-vstep-cap">{t(stage.captionKey)}</div>
              </div>
              <div className="ip-vstep-state">
                {state === "done" ? <span className="ip-vcheck">✓</span> : state === "active" ? <span className="ip-spin" /> : null}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

type Direction = { title?: string; angle?: string; whyBest?: string; executionHints?: string[] };
type HistoryItem = {
  id: string;
  status: string;
  createdAt: string;
  product: string;
  platform: string | null;
  videoType: string | null;
  language: string | null;
  duration: number | null;
  finalVideoUrl: string | null;
  productSummary: string | null;
  categoryLabel: string | null;
  sellingPoints: string[];
  targetAudience: string[];
  recommendedDirection: Direction | null;
};

// 任务状态以「是否真正拿到成片」为准:有视频 = Done;FAILED = Failed;其余(排队/理解/确认/生成中)一律 Creating。
type DerivedStatus = "done" | "creating" | "failed";
const derivedStatus = (h: { status: string; finalVideoUrl: string | null }): DerivedStatus =>
  h.finalVideoUrl ? "done" : h.status === "FAILED" ? "failed" : "creating";
const STATUS_TEXT_KEY: Record<DerivedStatus, string> = { done: "videos.status.done", creating: "videos.status.creating", failed: "videos.status.failed" };

type ImgItem = { file?: File; url: string; remoteUrl?: string };

export default function VideosPage() {
  const t = useT();
  const [phase, setPhase] = useState<Phase>("form");
  const [error, setError] = useState<string | null>(null);

  // 历史记录
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const r = await fetch("/api/ads/history", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Failed to load history");
      setHistory(j.runs || []);
    } catch (e: any) {
      setHistoryError(e.message);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  // 删除一条历史记录(乐观更新 + 后端级联删除)
  const removeHistory = useCallback(async (id: string) => {
    if (!window.confirm(t("videos.confirm.delete"))) return;
    setDeletingId(id);
    try {
      const r = await fetch(`/api/ads/run/${id}`, { method: "DELETE" });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || "Failed to delete");
      }
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch (e: any) {
      setHistoryError(e.message);
    } finally {
      setDeletingId(null);
    }
  }, [t]);

  // 有进行中的任务时每 5s 自动刷新
  useEffect(() => {
    const hasActive = history.some((h) => h.status === "RUNNING" || h.status === "PENDING");
    if (!hasActive) return;
    const t = setInterval(loadHistory, 5000);
    return () => clearInterval(t);
  }, [history, loadHistory]);

  // 表单
  const [images, setImages] = useState<ImgItem[]>([]);
  const [product, setProduct] = useState("");
  const [features, setFeatures] = useState("");
  const [platform, setPlatform] = useState("tiktok");
  const [platformOpen, setPlatformOpen] = useState(false);
  const [videoType, setVideoType] = useState("spoken_grass");
  const [videoTypeOpen, setVideoTypeOpen] = useState(false);
  const [language, setLanguage] = useState("en");
  const [duration, setDuration] = useState(15);
  const [aspectRatio, setAspectRatio] = useState(""); // 空串 = 自动(由脚本决策画幅)
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // 运行态
  const [runId, setRunId] = useState<string | null>(null);
  const [steps, setSteps] = useState<StepInfo[]>([]);
  const [finalVideoUrl, setFinalVideoUrl] = useState<string | null>(null);

  // 工作流已改为一口气跑完(理解→创意→视频),不再有用户确认环节。
  const busy = phase === "producing";

  // 投放平台:展示全集,下拉里按 China / International 分组(见 PLATFORM_GROUPS)。
  const { market } = useMarket();
  const { ensureAuth } = useAuth();
  const selectedPlatform = PLATFORM_CATALOG.find((p) => p.id === platform);
  const selectedVideoType = VIDEO_TYPES.find((v) => v.id === videoType);

  // ── 多图上传 ──
  const onPickImages = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    setImages((prev) => [...prev, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    e.target.value = "";
  };
  const removeImage = (i: number) => setImages((prev) => prev.filter((_, idx) => idx !== i));

  // ── 提交 → 跑 Skill1 ──
  const submit = async () => {
    if (!ensureAuth()) return; // 强制登录后才能生成
    if (!product.trim()) return setError(t("videos.error.productRequired"));
    setError(null);
    setFinalVideoUrl(null);
    setUploading(true);
    try {
      // 把所有图片上传到 TOS(已转存的复用),首张作主图
      const urls = await Promise.all(
        images.map(async (img) => {
          if (img.remoteUrl) return img.remoteUrl;
          if (!img.file) return null;
          const fd = new FormData();
          fd.append("file", img.file);
          const r = await fetch("/api/ads/upload", { method: "POST", body: fd });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || "Image upload failed");
          return j.url as string;
        })
      );
      const imageUrls = urls.filter((u): u is string => !!u);

      const r = await fetch("/api/ads/understand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product,
          features: lines(features),
          market,
          platform,
          videoType,
          language,
          duration,
          // 仅在用户显式选了画幅时透传;留空走"自动",由脚本决策。
          ...(aspectRatio ? { aspectRatio } : {}),
          productImageUrl: imageUrls[0],
          productImageUrls: imageUrls,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Submit failed");
      setRunId(j.runId);
      setSteps([]);
      setPhase("producing");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  };

  // 从首页跳转过来:/videos?run=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("run");
    if (id) { setRunId(id); setPhase("producing"); }
  }, []);

  // 从 ads 落地页 Generate Video 带过来的已填内容(与 /images 的 imgBrief 同构)。
  // 只有 ads 首页会写这个 key,主站首页流程不受影响。
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("vidBrief");
      if (!raw) return;
      const b = JSON.parse(raw);
      if (b.product) setProduct(b.product);
      if (b.features) setFeatures(b.features);
      if (b.language) setLanguage(b.language);
      if (b.platform && PLATFORM_CATALOG.some((p) => p.id === b.platform)) setPlatform(b.platform);
      if (Array.isArray(b.imageUrls) && b.imageUrls.length) {
        setImages(b.imageUrls.map((u: string) => ({ url: u, remoteUrl: u })));
      }
      sessionStorage.removeItem("vidBrief");
    } catch {}
  }, []);

  // ── 轮询 ──
  const poll = useCallback(async () => {
    if (!runId) return;
    try {
      const r = await fetch(`/api/ads/run/${runId}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Lookup failed");
      setSteps(j.steps || []);
      if (j.error) { setError(j.error); setPhase("error"); return; }
      if (phase === "producing" && j.finalVideoUrl) {
        setFinalVideoUrl(j.finalVideoUrl);
        setPhase("done");
        loadHistory();
        return;
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [runId, phase, loadHistory]);

  useEffect(() => {
    if (phase !== "producing") return;
    const t = setInterval(poll, 3000);
    poll();
    return () => clearInterval(t);
  }, [phase, poll]);

  const startNew = () => {
    setPhase("form");
    setError(null);
    setRunId(null);
    setSteps([]);
    setFinalVideoUrl(null);
  };

  const outHeading = phase === "done" ? t("videos.out.result") : busy ? t("videos.out.progress") : t("videos.out.output");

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
        <h1>{t("hero.videos.title")}</h1>
        <p>{t("hero.videos.subtitle")}</p>
      </section>

      <section className="ip-container ip-grid">
        {/* 操作区 */}
        <div className="ip-card">
          <div className="ip-field ip-field-img">
            <div className="ip-label">{t("videos.field.productImage")}</div>
            <div className="ip-upload">
              {images.map((img, i) => (
                <div className={`ip-thumb ${i === 0 ? "primary" : ""}`} key={i}>
                  <img src={img.url} alt="" />
                  <button type="button" className="ip-thumb-x" onClick={() => removeImage(i)}>×</button>
                </div>
              ))}
              <label className="ip-upload-add">
                <input type="file" accept="image/*" multiple onChange={onPickImages} hidden ref={fileRef} />
                <span className="plus">＋</span>
                <span>{t("videos.upload.add")}</span>
              </label>
            </div>
          </div>

          <div className="ip-row">
            <div className="ip-field">
              <div className="ip-label">{t("videos.field.productDescription")} <span className="req">*</span></div>
              <textarea className="ip-textarea" value={product} onChange={(e) => setProduct(e.target.value)}
                placeholder={t("videos.placeholder.productDescription")} />
            </div>

            <div className="ip-field">
              <div className="ip-label">{t("videos.field.sellingPoints")}</div>
              <textarea className="ip-textarea" value={features} onChange={(e) => setFeatures(e.target.value)}
                placeholder={t("videos.placeholder.sellingPoints")} />
            </div>
          </div>

          <div className="ip-row">
            <div className="ip-field">
              <div className="ip-label">{t("videos.field.targetPlatform")} <span className="req">*</span></div>
              <div className="ip-dd">
                <button type="button" className={`ip-input ip-dd-btn ${platform ? "" : "placeholder"}`} onClick={() => setPlatformOpen((o) => !o)}>
                  {selectedPlatform ? (
                    <span className="ip-dd-val">{selectedPlatform.logo && <img src={`/brands/${selectedPlatform.logo}.svg`} alt="" />}{selectedPlatform.label}</span>
                  ) : (<span>{t("videos.placeholder.selectPlatform")}</span>)}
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
              <div className="ip-label">{t("videos.field.videoType")}</div>
              <div className="ip-dd">
                <button type="button" className="ip-input ip-dd-btn" onClick={() => setVideoTypeOpen((o) => !o)}>
                  <span className="ip-dd-val">
                    <span className="vt-ic">{selectedVideoType?.icon}</span>
                    {selectedVideoType ? t(selectedVideoType.key) : ""}
                  </span>
                  <span>▾</span>
                </button>
                {videoTypeOpen && (
                  <>
                    <div className="ip-dd-backdrop" onClick={() => setVideoTypeOpen(false)} />
                    <div className="ip-dd-menu">
                      {VIDEO_TYPES.map((v) => (
                        <button type="button" key={v.id} className={`ip-dd-item ${videoType === v.id ? "active" : ""}`}
                          onClick={() => { setVideoType(v.id); setVideoTypeOpen(false); }}>
                          <span className="vt-ic">{v.icon}</span>{t(v.key)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="ip-field">
            <div className="ip-label">{t("videos.field.outputLanguage")}</div>
            <div className="ip-seg">
              {LANGUAGES.map((l) => (
                <button type="button" key={l.id} className={`ip-chip ${language === l.id ? "active" : ""}`} onClick={() => setLanguage(l.id)}>
                  <img src={`/flags/${l.cc}.svg`} alt="" />{l.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ip-row ip-row-top">
            <div className="ip-field">
              <div className="ip-label">{t("videos.field.videoLength")}</div>
              <div className="ip-seg">
                {DURATIONS.map((d) => (
                  <button type="button" key={d.id} className={`ip-chip ${duration === d.id ? "active" : ""}`} onClick={() => setDuration(d.id)}>{d.label}</button>
                ))}
              </div>
            </div>

            <div className="ip-field">
              <div className="ip-label">{t("videos.field.aspectRatio")}</div>
              <div className="ip-seg">
                {ASPECT_RATIOS.map((a) => (
                  <button type="button" key={a.id || "auto"} className={`ip-chip ${aspectRatio === a.id ? "active" : ""}`} onClick={() => setAspectRatio(a.id)}>{a.labelKey ? t(a.labelKey) : a.label}</button>
                ))}
              </div>
            </div>
          </div>

          {error && phase === "form" && <div className="ip-err">{error}</div>}
          <button className="ip-gen" onClick={busy ? startNew : submit} disabled={uploading}>
            {uploading ? t("videos.button.uploading") : busy ? t("videos.button.startNew") : t("videos.button.generate")}
          </button>
        </div>

        {/* 右:执行情况 / 结果 */}
        <div className="ip-card">
          <h3>{outHeading}</h3>

          {phase === "form" && (
            <div className="ip-empty">{t("videos.empty.line1")}<br />{t("videos.empty.line2")}</div>
          )}

          {phase === "producing" && <ProgressSteps steps={steps} />}

          {phase === "producing" && (
            <div className="ip-summary" style={{ marginTop: 14 }}>
              {t("videos.note.keepOpen")}
            </div>
          )}

          {phase === "done" && finalVideoUrl && (
            <div className="ip-vresult">
              <video src={finalVideoUrl} controls />
              <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <a className="ip-vfoot" style={{ color: "#9db4ff", fontSize: 13, textDecoration: "none" }} href={finalVideoUrl} target="_blank" rel="noreferrer">{t("videos.button.openDownload")}</a>
                <button className="ip-refresh" onClick={startNew}>{t("videos.button.makeAnother")}</button>
              </div>
            </div>
          )}

          {phase === "error" && (
            <>
              <div className="ip-err">{t("videos.error.generationFailed")} {error}</div>
              <button className="ip-gen" style={{ marginTop: 12 }} onClick={startNew}>{t("videos.button.backRetry")}</button>
            </>
          )}
        </div>
      </section>

      {/* Recent tasks */}
      <section className="ip-container" style={{ paddingBottom: 60 }}>
        <div className="ip-card">
          <h3 style={{ display: "flex", justifyContent: "space-between" }}>
            <span>{t("recent.title")}</span>
            <button type="button" className="ip-refresh" onClick={loadHistory} disabled={historyLoading}>
              {historyLoading ? "…" : `↻ ${t("recent.refresh")}`}
            </button>
          </h3>

          {historyError && <div className="ip-err">{historyError}</div>}
          {!historyError && !historyLoading && history.length === 0 && (
            <div className="ip-empty">{t("videos.recent.empty")}</div>
          )}

          <div className="ip-vrecent">
            {history.map((h) => {
              const dir = h.recommendedDirection;
              const hasUnderstanding = !!h.productSummary || h.sellingPoints.length > 0 || h.targetAudience.length > 0 || !!dir;
              const ds = derivedStatus(h);
              return (
                <div className="ip-vcard" key={h.id}>
                  <div className={`ip-vthumb ${h.finalVideoUrl ? "ready" : ""}`}
                    onClick={() => h.finalVideoUrl && setLightboxUrl(h.finalVideoUrl)}>
                    <button className="ip-vdel" type="button" aria-label={t("common.delete")} title={t("common.delete")}
                      disabled={deletingId === h.id}
                      onClick={(e) => { e.stopPropagation(); removeHistory(h.id); }}>×</button>
                    {h.finalVideoUrl ? (
                      <>
                        <video src={`${h.finalVideoUrl}#t=0.5`} preload="metadata" muted playsInline />
                        <button className="ip-vplay" aria-label={t("videos.aria.play")} type="button">
                          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
                        </button>
                      </>
                    ) : (
                      <span className="ip-vstate">{ds === "failed" ? t("videos.recent.generationFailed") : t("videos.recent.generating")}</span>
                    )}
                    <span className={`ip-vbadge ${ds}`}>{t(STATUS_TEXT_KEY[ds])}</span>
                  </div>

                  <div className="ip-vbody">
                    <div className="ip-vtitle">{h.product || h.productSummary || t("videos.recent.untitled")}</div>
                    <div className="ip-vmeta">
                      <span className="ip-tag">{h.platform ? PLATFORM_LABEL[h.platform] || h.platform : "—"}</span>
                      <span className="ip-tag">{h.videoType ? (VIDEO_TYPE_KEY[h.videoType] ? t(VIDEO_TYPE_KEY[h.videoType]) : h.videoType) : "—"}</span>
                      <span className="ip-tag">{h.duration ? `${h.duration}s` : "—"}</span>
                    </div>

                    {hasUnderstanding && (
                      <details className="ip-vdetails">
                        <summary>{t("videos.details.summary")}</summary>
                        <div className="ip-vdbody">
                          {(h.productSummary || h.categoryLabel || h.sellingPoints.length > 0 || h.targetAudience.length > 0) && (
                            <div>
                              <div className="ip-vsec-title">{t("videos.details.productUnderstanding")}</div>
                              {h.productSummary && <p className="ip-vsec-sum">{h.productSummary}</p>}
                              {h.categoryLabel && <div className="ip-vline"><span className="ip-vlabel">{t("videos.details.category")}</span><span className="ip-tag">{h.categoryLabel}</span></div>}
                              {h.sellingPoints.length > 0 && (
                                <div className="ip-vline"><span className="ip-vlabel">{t("videos.details.sellingPoints")}</span><ul className="ip-vlist">{h.sellingPoints.map((p, i) => <li key={i}>{p}</li>)}</ul></div>
                              )}
                              {h.targetAudience.length > 0 && (
                                <div className="ip-vline"><span className="ip-vlabel">{t("videos.details.audience")}</span><ul className="ip-vlist">{h.targetAudience.map((p, i) => <li key={i}>{p}</li>)}</ul></div>
                              )}
                            </div>
                          )}
                          {dir && (dir.title || dir.angle || dir.whyBest) && (
                            <div>
                              <div className="ip-vsec-title">{t("videos.details.creativeDirection")}</div>
                              {dir.title && <p className="ip-vsec-sum"><b>{dir.title}</b></p>}
                              {dir.angle && <div className="ip-vline"><span className="ip-vlabel">{t("videos.details.angle")}</span><span className="ip-vval">{dir.angle}</span></div>}
                              {dir.whyBest && <div className="ip-vline"><span className="ip-vlabel">{t("videos.details.whyBest")}</span><span className="ip-vval">{dir.whyBest}</span></div>}
                            </div>
                          )}
                        </div>
                      </details>
                    )}

                    <div className="ip-vfoot">
                      <span className="t">{new Date(h.createdAt).toLocaleString("en-US")}</span>
                      {h.finalVideoUrl && <a href={h.finalVideoUrl} target="_blank" rel="noreferrer">{t("videos.button.download")}</a>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 放大播放 lightbox */}
      {lightboxUrl && (
        <div className="ip-vlight" onClick={() => setLightboxUrl(null)}>
          <button className="ip-vlight-x" aria-label={t("videos.aria.close")} type="button" onClick={() => setLightboxUrl(null)}>×</button>
          <video src={lightboxUrl} controls autoPlay onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
