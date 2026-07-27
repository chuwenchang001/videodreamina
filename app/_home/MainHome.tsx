"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import "../landing.css";
import { PLATFORM_CATALOG, PLATFORM_GROUPS } from "@backend/config/platforms.js";
import { useMarket, useT } from "@backend/i18n/provider.js";
import { useAuth } from "@backend/auth/client.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import BrandMark from "../_components/BrandMark";
import TopNavLinks from "../_components/TopNavLinks";
import PartnerNavLink from "../_components/PartnerNavLink";
import WhyIcon from "../_components/WhyIcon";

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

// Target Platform 列表按当前 market 过滤(见组件内 platformsForMarket)。

// showcase 样例:每组「原始产品 → 生成的广告」。视频 tab 的 ad 是 mp4,图片 tab 是 png。
const TOS = "https://video-victor.tos-ap-southeast-1.bytepluses.com/VideDreamina";
const VIDEO_SAMPLES = [
  { product: `${TOS}/Melissa%20Shoes.jpg`, ad: `${TOS}/ads%20image-bedsheet` },
  { product: `${TOS}/bedsheet`, ad: `${TOS}/ads%20video-bedsheet` },
  { product: `${TOS}/vaccum`, ad: `${TOS}/ads%20video-vaccum` },
];
const IMAGE_SAMPLES = [
  { product: `${TOS}/Melissa%20Shoes.jpg`, ad: `${TOS}/7b4640db-e6b6-4078-acae-ac742692a4d6.png` },
  { product: `${TOS}/bedsheet`, ad: `${TOS}/ads%20image-water%20cup` },
  { product: `${TOS}/vaccum`, ad: `${TOS}/ads%20image-vacuum` },
];

const WHY = [
  { name: "model", tk: "home.why.aiModelPhotos" },
  { name: "poster", tk: "home.why.lifestylePosters" },
  { name: "video", tk: "home.why.adVideos" },
  { name: "lang", tk: "home.why.multiLanguage" },
  { name: "platform", tk: "home.why.multiPlatform" },
  { name: "publish", tk: "home.why.directPublishing" },
];

const MAX = 500;

export default function MainHome() {
  const t = useT();
  const [lang, setLang] = useState("en");
  const [tab, setTab] = useState<"image" | "video">("video");
  const [lightbox, setLightbox] = useState<{ type: "image" | "video"; src: string } | null>(null);
  const [desc, setDesc] = useState("");
  const [points, setPoints] = useState("");
  const [platform, setPlatform] = useState("");
  const [platformOpen, setPlatformOpen] = useState(false);
  const [images, setImages] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const router = useRouter();

  // 投放平台:展示全集,下拉里按 China / International 分组(见 PLATFORM_GROUPS)。
  const { market } = useMarket();
  const { ensureAuth, user } = useAuth();
  const selectedPlatform = PLATFORM_CATALOG.find((p) => p.id === platform);

  // 登录后拉订阅/免费额度状态,用于动态切换生成按钮文案
  const [entitle, setEntitle] = useState<{
    hasSub: boolean;
    free: { videos: { remaining: number }; images: { remaining: number } };
  } | null>(null);
  useEffect(() => {
    if (!user) return setEntitle(null);
    let alive = true;
    fetch("/api/subscription", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && j) setEntitle({ hasSub: !!j.subscription?.usable, free: j.freeTrial });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user]);

  // 生成按钮文案:有订阅→普通;免费额度还有(或未登录)→(free trial);免费用完→(subscribe to unlock)
  const genLabel = (kind: "image" | "video") => {
    const base = kind === "image" ? `✨ ${t("home.gen.image")}` : `🎬 ${t("home.gen.video")}`;
    const tail = "";
    if (entitle?.hasSub) return `${base}${tail}`;
    const remaining = entitle
      ? kind === "image"
        ? entitle.free.images.remaining
        : entitle.free.videos.remaining
      : null;
    if (remaining === 0) return `${base} ${t("home.gen.unlock")}${tail}`;
    return `${base} ${t("home.gen.freeTrial")}${tail}`;
  };

  // 上传图片到 TOS → 建 run(Skill1)→ 跳转 /videos 看进度
  const generate = async (mode: "image" | "video") => {
    if (!ensureAuth()) return; // 强制登录后才能生成
    setErr(null);
    if (!desc.trim()) return setErr(t("home.err.fillDescription"));
    if (images.length === 0) return setErr(t("home.err.uploadImage"));
    if (!platform) return setErr(t("home.err.selectPlatform"));
    setBusy(true);
    try {
      // 1) 所有图片并行上传到 TOS
      const urls = await Promise.all(
        images.map(async (img) => {
          const fd = new FormData();
          fd.append("file", img.file);
          const r = await fetch("/api/ads/upload", { method: "POST", body: fd });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || t("home.err.uploadFailed"));
          return j.url as string;
        })
      );
      // 2) 建 run + 入队 Skill1
      const r = await fetch("/api/ads/understand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product: desc,
          features: points.split("\n").map((s) => s.trim()).filter(Boolean),
          market,
          // 平台 id 与视频管线 taxonomy 一致,直接透传
          platform,
          language: lang,
          videoType: mode === "video" ? "spoken_grass" : "image_only",
          productImageUrl: urls[0],
          productImageUrls: urls,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("home.err.startFailed"));
      // 3) 跳到 /videos 续跑流程(理解 → 确认 → 生成)
      router.push(`/videos?run=${j.runId}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  // Generate Images → 把已填文本 + 已上传图片(转存 TOS)带到 /images(图片管线页)
  const goToImages = async () => {
    if (!ensureAuth()) return; // 强制登录后才能生成
    setErr(null);
    if (!desc.trim()) return setErr(t("home.err.fillDescription"));
    setBusy(true);
    try {
      // 图片先并行上传 TOS,把 URL 一起带过去 → /images 无需重传
      const imageUrls = images.length
        ? await Promise.all(
            images.map(async (img) => {
              const fd = new FormData();
              fd.append("file", img.file);
              const r = await fetch("/api/ads/upload", { method: "POST", body: fd });
              const j = await r.json();
              if (!r.ok) throw new Error(j.error || t("home.err.uploadFailed"));
              return j.url as string;
            })
          )
        : [];
      sessionStorage.setItem(
        "imgBrief",
        JSON.stringify({
          product: desc,
          points,
          language: lang,
          platform,
          imageUrls,
        })
      );
      router.push("/images");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const onPickImages = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    setImages((prev) => [
      ...prev,
      ...files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
    e.target.value = "";
  };
  const removeImage = (i: number) =>
    setImages((prev) => prev.filter((_, idx) => idx !== i));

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
            <Link href="/videos" className="lp-cta">{t("home.header.startFreeTrial")}</Link>
          </nav>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="lp-container lp-hero">
        {/* 左侧 */}
        <div className="lp-hero-left">
          <span className="lp-badge">⚡ {t("home.hero.badge")}</span>
          <h1 className="lp-h1">
            {t("home.hero.titleLead")} <span className="grad">{t("home.hero.titleHighlight")}</span>
          </h1>

          <div className="lp-brands">
            <span><img src="/brands/tiktok.svg" alt="TikTok" /> TikTok</span>
            <span><img src="/brands/facebook.svg" alt="Facebook" /> Facebook</span>
            <span><img src="/brands/instagram.svg" alt="Instagram" /> Instagram</span>
            <span><img src="/brands/tiktok.svg" alt="抖音" /> 抖音</span>
            <span><img src="/brands/amazon.svg" alt="Amazon" /> Amazon</span>
            <span className="more">••• &amp; {t("home.hero.more")}</span>
          </div>
        </div>

        {/* 下方操作区表单 */}
        <div className="lp-hero-right">
        <div className="lp-form">
          <div className="lp-form-grid">
          <div className="lp-field">
            <div className="lp-label">
              {t("home.form.productImage")} <span className="req">*</span>
            </div>
            <div className="lp-upload">
              {images.map((img, i) => (
                <div className="lp-thumb" key={i}>
                  <img src={img.url} alt={`product ${i + 1}`} />
                  <button
                    type="button"
                    className="lp-thumb-x"
                    onClick={() => removeImage(i)}
                    aria-label={t("home.form.removeImage")}
                  >
                    ×
                  </button>
                </div>
              ))}
              <label className="lp-upload-add">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={onPickImages}
                  hidden
                />
                <span className="plus">＋</span>
                <span className="t">{t("home.form.addImages")}</span>
              </label>
            </div>
          </div>

          <div className="lp-field">
            <div className="lp-label">
              {t("home.form.productDescription")} <span className="req">*</span>
            </div>
            <textarea
              className="lp-textarea"
              maxLength={MAX}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder={t("home.form.descriptionPlaceholder")}
            />
            <div className="lp-field-foot">
              <span className="lp-hint" />
              <span className="lp-count">{desc.length} / {MAX}</span>
            </div>
          </div>

          <div className="lp-field">
            <div className="lp-label">
              {t("home.form.sellingPoints")} <span className="req">*</span>
            </div>
            <textarea
              className="lp-textarea"
              maxLength={MAX}
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              placeholder={t("home.form.sellingPointsPlaceholder")}
            />
            <div className="lp-field-foot">
              <span className="lp-hint" />
              <span className="lp-count">{points.length} / {MAX}</span>
            </div>
          </div>

          <div className="lp-field">
            <div className="lp-label">
              {t("home.form.targetPlatform")} <span className="req">*</span>
            </div>
            <div className="lp-dd">
              <button
                type="button"
                className={`lp-input lp-dd-btn ${platform ? "" : "placeholder"}`}
                onClick={() => setPlatformOpen((o) => !o)}
              >
                {selectedPlatform ? (
                  <span className="lp-dd-val">
                    {selectedPlatform.logo && (
                      <img src={`/brands/${selectedPlatform.logo}.svg`} alt="" />
                    )}
                    {selectedPlatform.label}
                  </span>
                ) : (
                  <span>{t("home.form.selectPlatform")}</span>
                )}
                <span className="lp-dd-caret">▾</span>
              </button>
              {platformOpen && (
                <>
                  <div
                    className="lp-dd-backdrop"
                    onClick={() => setPlatformOpen(false)}
                  />
                  <div className="lp-dd-menu">
                    {PLATFORM_GROUPS.map((g) => (
                      <div className="lp-dd-group" key={g.id}>
                        <div className="lp-dd-grouphead">{g.label}</div>
                        {g.platforms.map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            className={`lp-dd-item ${platform === p.id ? "active" : ""}`}
                            onClick={() => {
                              setPlatform(p.id);
                              setPlatformOpen(false);
                            }}
                          >
                            {p.logo && <img src={`/brands/${p.logo}.svg`} alt="" />}
                            {p.label}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="lp-field lp-field--full">
            <div className="lp-label">
              {t("home.form.outputLanguage")} <span className="info">{t("home.form.imagesAndVideos")}</span>
            </div>
            <div className="lp-langs">
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  className={`lp-chip ${lang === l.id ? "active" : ""}`}
                  onClick={() => setLang(l.id)}
                >
                  <img className="flag" src={`/flags/${l.cc}.svg`} alt="" />
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          </div>

          {err && <div className="lp-err">{err}</div>}
          <div className="lp-gen">
            <button
              type="button"
              className="gen-img"
              onClick={goToImages}
              disabled={busy}
            >
              {busy ? t("home.gen.starting") : genLabel("image")}
            </button>
            <button
              type="button"
              className="gen-vid"
              onClick={() => generate("video")}
              disabled={busy}
            >
              {busy ? t("home.gen.starting") : genLabel("video")}
            </button>
          </div>
        </div>
        </div>
      </section>

      {/* ── See What AI Can Create ── */}
      <section className="lp-container lp-section">
        <h2 className="lp-h2">{t("home.showcase.title")}</h2>
        <p className="lp-eyebrow">
          <span className="spk">✦</span> {t("home.showcase.eyebrow")} <span className="spk">✦</span>
        </p>
        <div className="lp-tabs">
          <button className={tab === "video" ? "active" : ""} onClick={() => setTab("video")}>
            {t("home.showcase.tabVideo")}
          </button>
          <button className={tab === "image" ? "active" : ""} onClick={() => setTab("image")}>
            {t("home.showcase.tabImage")}
          </button>
        </div>

        {/* 每组:原始产品 → 生成的广告(用箭头表达「由这个产品生成了这个广告」)*/}
        <div className="lp-pairs">
          {(tab === "video" ? VIDEO_SAMPLES : IMAGE_SAMPLES).map((s, i) => (
            <div className="lp-pair" key={`${tab}-${i}`}>
              <figure className="lp-pair-media lp-clickable" onClick={() => setLightbox({ type: "image", src: s.product })}>
                <span className="lp-pair-tag">{t("home.showcase.originalProduct")}</span>
                <img src={s.product} alt="Original product" loading="lazy" />
              </figure>
              <div className="lp-pair-arrow"><span className="ai">AI</span><span className="arr">→</span></div>
              <figure
                className="lp-pair-media lp-clickable"
                onClick={() => setLightbox(tab === "video" ? { type: "video", src: s.ad } : { type: "image", src: s.ad })}
              >
                <span className="lp-pair-tag accent">
                  {tab === "video" ? t("home.showcase.adsVideo") : t("home.showcase.adsImage")}
                </span>
                {tab === "video" ? (
                  <>
                    <video src={s.ad} muted loop autoPlay playsInline preload="metadata" />
                    <span className="lp-pair-play" aria-hidden="true">▶</span>
                  </>
                ) : (
                  <img src={s.ad} alt="Generated ad" loading="lazy" />
                )}
              </figure>
            </div>
          ))}
        </div>
        <Link href={tab === "video" ? "/videos" : "/images"} className="lp-view-more">
          {t("home.showcase.viewMore")} →
        </Link>
      </section>

      {/* ── Why E-commerce Sellers Love It ── */}
      <section className="lp-container lp-section">
        <h2 className="lp-h2">{t("home.why.title")}</h2>
        <div style={{ height: 18 }} />
        <div className="lp-why">
          {WHY.map((w) => (
            <div className="wcard" key={w.tk}>
              <div className="wicon"><WhyIcon name={w.name} /></div>
              <div className="wtitle">{t(w.tk)}</div>
              <div className="wbar" />
            </div>
          ))}
        </div>
      </section>

      {/* ── Stats ── */}
      <section className="lp-container">
        <div className="lp-stats">
          <div className="lp-trust">
            <div className="t1">{t("home.stats.trusted")}</div>
            <div className="t2">
              <span className="stars">★★★★★</span>
              <span><strong>4.9 / 5</strong> {t("home.stats.fromUsers")}</span>
            </div>
          </div>
          <div className="lp-stat">
            <div className="num">10W+</div>
            <div className="lbl">{t("home.stats.assetsGenerated")}</div>
          </div>
          <div className="lp-stat">
            <div className="num">3 mins</div>
            <div className="lbl">{t("home.stats.avgTime")}</div>
          </div>
          <div className="lp-stat">
            <div className="num">98%</div>
            <div className="lbl">{t("home.stats.satisfaction")}</div>
          </div>
        </div>
      </section>

      {/* 样例点击放大:图片放大查看;视频带声音播放(用户点击为手势,允许有声自动播放) */}
      {lightbox && (
        <div className="lp-light" onClick={() => setLightbox(null)}>
          <button className="lp-light-x" type="button" aria-label="Close" onClick={() => setLightbox(null)}>×</button>
          {lightbox.type === "video" ? (
            <video src={lightbox.src} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} />
          ) : (
            <img src={lightbox.src} alt="" onClick={(e) => e.stopPropagation()} />
          )}
        </div>
      )}
    </div>
  );
}
