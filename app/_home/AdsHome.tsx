"use client";

// ads.videodreamina.ai 落地页(严格参考 2026-07 设计稿)。
// 与主站首页 MainHome 并存,由 app/page.tsx 按 Host 分流;样式独立在 ads-landing.css(.ah 作用域)。
//
// 漏斗设计:首页只收「一张产品图」,点 Generate Video / Image 后把图上传到 TOS,
// 写 sessionStorage(vidBrief / imgBrief)再跳到 /videos 或 /images 填其余字段并生成。
// 两个目标页本来就有完整表单,这里不重复造。

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import "../ads-landing.css";
import { useT } from "@backend/i18n/provider.js";
import { useAuth } from "@backend/auth/client.js";
import MarketSwitcher from "../_components/MarketSwitcher";
import UserMenu from "../_components/UserMenu";
import BrandMark from "../_components/BrandMark";
import PartnerNavLink from "../_components/PartnerNavLink";
import WhyIcon from "../_components/WhyIcon";

const TOS = "https://video-victor.tos-ap-southeast-1.bytepluses.com/VideDreamina";

// showcase 样例(沿用主站首页同一批素材):每组「原始产品 → 生成的广告」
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

// Hero 右侧流程演示:同一件产品贯穿「产品图 → AI → 广告图 → 广告视频」。
const FLOW = {
  product: `${TOS}/vaccum`,
  adImage: `${TOS}/ads%20image-vacuum`,
  adVideo: `${TOS}/ads%20video-vaccum`,
};

// "Optimized for" 平台行(图标取自 public/brands)
const OPTIMIZED = [
  { logo: "tiktok", label: "TikTok" },
  { logo: "facebook", label: "Meta" },
  { logo: "instagram", label: "Instagram" },
  { logo: "youtube", label: "YouTube" },
  { logo: "amazon", label: "Amazon" },
  { logo: "shopee", label: "Shopee" },
];

// 底部 "Trusted by" 灰度 logo 行
const TRUSTED = [
  { logo: "tiktok", label: "TikTok Shop" },
  { logo: "amazon", label: "Amazon" },
  { logo: "facebook", label: "Meta" },
  { logo: "shopee", label: "Shopee" },
  { logo: "lazada", label: "Lazada" },
  { logo: "youtube", label: "YouTube" },
];

const HOW = [
  { n: 1, icon: "upload", tk: "s1" },
  { n: 2, icon: "spark", tk: "s2" },
  { n: 3, icon: "image", tk: "s3" },
  { n: 4, icon: "play", tk: "s4" },
] as const;

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

function StepIcon({ name }: { name: string }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "upload")
    return (
      <svg {...common}>
        <path d="M12 16V8m0 0-3.2 3.2M12 8l3.2 3.2" />
        <path d="M20 16.5a3.5 3.5 0 0 0-2.2-6.4A5.6 5.6 0 0 0 6.4 10 3.6 3.6 0 0 0 6 17" />
      </svg>
    );
  if (name === "spark")
    return (
      <svg {...common}>
        <path d="M12 3.5l1.7 4.6 4.6 1.7-4.6 1.7L12 16.1l-1.7-4.6L5.7 9.8l4.6-1.7L12 3.5z" />
        <path d="M18.5 15.5l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1z" />
      </svg>
    );
  if (name === "image")
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <circle cx="8.5" cy="10" r="1.6" />
        <path d="M4 17l4.5-4.2a2 2 0 0 1 2.7 0L20 19" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M10.2 8.6l5.2 3.4-5.2 3.4V8.6z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function AdsHome() {
  const t = useT();
  const router = useRouter();
  const { ensureAuth } = useAuth();

  const [file, setFile] = useState<{ file: File; url: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<null | "video" | "image">(null);
  const [err, setErr] = useState<string | null>(null);
  const [productsOpen, setProductsOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // showcase 区(保留自主站首页)
  const [tab, setTab] = useState<"image" | "video">("video");
  const [lightbox, setLightbox] = useState<{ type: "image" | "video"; src: string } | null>(null);

  // objectURL 生命周期跟随所选文件,组件卸载/换图时回收
  useEffect(() => {
    return () => {
      if (file) URL.revokeObjectURL(file.url);
    };
  }, [file]);

  const accept = (f: File | undefined) => {
    if (!f) return;
    if (!ACCEPT.includes(f.type)) return setErr(t("adshome.upload.errType"));
    setErr(null);
    setFile((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return { file: f, url: URL.createObjectURL(f) };
    });
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    accept(e.target.files?.[0]);
    e.target.value = "";
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    accept(e.dataTransfer.files?.[0]);
  };

  const clearFile = () => {
    setFile((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  // 上传产品图 → 写 brief → 跳到对应生成页继续填表单
  const go = async (mode: "video" | "image") => {
    if (!ensureAuth()) return; // 与主站一致:必须登录才能生成
    if (!file) {
      setErr(t("adshome.upload.errNeeded"));
      return;
    }
    setErr(null);
    setBusy(mode);
    try {
      const fd = new FormData();
      fd.append("file", file.file);
      const r = await fetch("/api/ads/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Upload failed");
      const brief = JSON.stringify({ imageUrls: [j.url as string] });
      if (mode === "video") {
        sessionStorage.setItem("vidBrief", brief);
        router.push("/videos");
      } else {
        sessionStorage.setItem("imgBrief", brief);
        router.push("/images");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  return (
    <div className="ah">
      {/* ── Header ── */}
      <header className="ah-header">
        <div className="ah-container ah-header-in">
          <Link href="/" className="ah-logo">
            <BrandMark size={30} />
            <span>AI Ads Studio</span>
          </Link>

          <nav className="ah-nav">
            <div
              className="ah-dd"
              onMouseEnter={() => setProductsOpen(true)}
              onMouseLeave={() => setProductsOpen(false)}
            >
              <button
                type="button"
                className="ah-navlink ah-navlink-dd"
                onClick={() => setProductsOpen((o) => !o)}
                aria-expanded={productsOpen}
              >
                {t("adshome.nav.products")}
                <span className="ah-caret" aria-hidden="true">▾</span>
              </button>
              {productsOpen && (
                <div className="ah-dd-menu">
                  <Link href="/videos" onClick={() => setProductsOpen(false)}>
                    {t("nav.adsVideo")}
                  </Link>
                  <Link href="/images" onClick={() => setProductsOpen(false)}>
                    {t("nav.adsImage")}
                  </Link>
                </div>
              )}
            </div>
            <a href="#examples" className="ah-navlink">{t("adshome.nav.examples")}</a>
            <Link href="/pricing" className="ah-navlink">{t("adshome.nav.pricing")}</Link>
            <PartnerNavLink />
          </nav>

          <div className="ah-actions">
            <MarketSwitcher />
            <UserMenu />
            <Link href="/videos" className="ah-cta-top">{t("adshome.nav.startFreeTrial")}</Link>
          </div>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="ah-container ah-hero">
        {/* 左:标题 + 上传 + 双 CTA + 平台行 */}
        <div className="ah-hero-left">
          <span className="ah-badge">
            <span className="bolt" aria-hidden="true">⚡</span> {t("adshome.hero.badge")}
          </span>

          <h1 className="ah-h1">
            {t("adshome.hero.titleLead")}{" "}
            <span className="grad">{t("adshome.hero.titleHighlight")}</span>
          </h1>
          <p className="ah-sub">{t("adshome.hero.subtitle")}</p>

          <div
            className={`ah-drop ${dragging ? "on" : ""} ${file ? "filled" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !file && fileRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (!file && (e.key === "Enter" || e.key === " ")) fileRef.current?.click(); }}
          >
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} hidden />
            {file ? (
              <div className="ah-drop-preview">
                <img src={file.url} alt="" />
                <div className="ah-drop-meta">
                  <div className="nm">{file.file.name}</div>
                  <div className="row">
                    <button type="button" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}>
                      {t("adshome.upload.title")}
                    </button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); clearFile(); }}>
                      {t("adshome.upload.remove")}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <span className="ah-drop-ico" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V8m0 0-3.2 3.2M12 8l3.2 3.2" />
                    <path d="M20 16.5a3.5 3.5 0 0 0-2.2-6.4A5.6 5.6 0 0 0 6.4 10 3.6 3.6 0 0 0 6 17" />
                  </svg>
                </span>
                <div className="ah-drop-t">{t("adshome.upload.title")}</div>
                <div className="ah-drop-h">{t("adshome.upload.hint")}</div>
                <div className="ah-drop-f">{t("adshome.upload.formats")}</div>
              </>
            )}
          </div>

          {err && <div className="ah-err">{err}</div>}

          <div className="ah-ctas">
            <button type="button" className="ah-cta ah-cta-vid" disabled={!!busy} onClick={() => go("video")}>
              <span className="l">
                <span className="i" aria-hidden="true">🎬</span>
                {busy === "video" ? t("adshome.cta.working") : t("adshome.cta.video")}
              </span>
              <span className="s">{t("adshome.cta.videoSub")}</span>
            </button>
            <button type="button" className="ah-cta ah-cta-img" disabled={!!busy} onClick={() => go("image")}>
              <span className="l">
                <span className="i" aria-hidden="true">🖼</span>
                {busy === "image" ? t("adshome.cta.working") : t("adshome.cta.image")}
              </span>
              <span className="s">{t("adshome.cta.imageSub")}</span>
            </button>
          </div>

          <div className="ah-optimized">
            <span className="cap">{t("adshome.optimizedFor")}</span>
            <ul>
              {OPTIMIZED.map((p) => (
                <li key={p.logo}>
                  <img src={`/brands/${p.logo}.svg`} alt="" />
                  <span>{p.label}</span>
                </li>
              ))}
              <li className="more">
                <span className="dots" aria-hidden="true">•••</span>
                <span>{t("adshome.brand.more")}</span>
              </li>
            </ul>
          </div>
        </div>

        {/* 右:产品图 → AI → 广告图 → 广告视频 的流程演示 */}
        <div className="ah-hero-right">
          <div className="ah-flow">
            <div className="ah-flow-tabs">
              {[1, 2, 3, 4].map((n) => (
                <div className={`ah-flow-tab ${n === 1 ? "on" : ""}`} key={n}>
                  <span className="n">{n}</span>
                  {t(`adshome.flow.step${n}`)}
                </div>
              ))}
            </div>

            <div className="ah-flow-strip">
              <figure className="ah-flow-cell">
                <img src={FLOW.product} alt="" loading="lazy" />
              </figure>
              <span className="ah-flow-arrow" aria-hidden="true">→</span>

              <div className="ah-flow-cell ah-flow-ai">
                <div className="orb"><span>AI</span></div>
                <figcaption>{t("adshome.flow.aiCaption")}</figcaption>
              </div>
              <span className="ah-flow-arrow" aria-hidden="true">→</span>

              <figure className="ah-flow-cell">
                <img src={FLOW.adImage} alt="" loading="lazy" />
              </figure>
              <span className="ah-flow-arrow" aria-hidden="true">→</span>

              <figure className="ah-flow-cell">
                <video src={FLOW.adVideo} muted loop autoPlay playsInline preload="metadata" />
                <span className="ah-flow-play" aria-hidden="true">▶</span>
              </figure>
            </div>
          </div>
          <p className="ah-flow-foot">{t("adshome.flow.footer")}</p>
        </div>
      </section>

      {/* ── How It Works ── */}
      <section className="ah-how-wrap">
        <div className="ah-container">
          <h2 className="ah-h2">{t("adshome.how.title")}</h2>
          <ol className="ah-how">
            {HOW.map((s) => (
              <li key={s.n}>
                <span className="ah-how-ico"><StepIcon name={s.icon} /></span>
                <div className="ah-how-txt">
                  <div className="ah-how-t">
                    <span className="n">{s.n}</span>
                    {t(`adshome.how.${s.tk}.title`)}
                  </div>
                  <p>{t(`adshome.how.${s.tk}.desc`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Trusted by ── */}
      <section className="ah-trusted-wrap">
        <div className="ah-container">
          <p className="ah-trusted-t">{t("adshome.trusted.title")}</p>
          <ul className="ah-trusted">
            {TRUSTED.map((b) => (
              <li key={b.label}>
                <img src={`/brands/${b.logo}.svg`} alt="" />
                <span>{b.label}</span>
              </li>
            ))}
            <li className="more">{t("adshome.trusted.more")}</li>
          </ul>
        </div>
      </section>

      {/* ── See What AI Can Create(顶导 Examples 锚点)── */}
      <section id="examples" className="ah-container ah-section">
        <h2 className="ah-h2">{t("home.showcase.title")}</h2>
        <p className="ah-eyebrow">
          <span className="spk">✦</span> {t("home.showcase.eyebrow")} <span className="spk">✦</span>
        </p>
        <div className="ah-tabs">
          <button className={tab === "video" ? "on" : ""} onClick={() => setTab("video")}>
            {t("home.showcase.tabVideo")}
          </button>
          <button className={tab === "image" ? "on" : ""} onClick={() => setTab("image")}>
            {t("home.showcase.tabImage")}
          </button>
        </div>

        <div className="ah-pairs">
          {(tab === "video" ? VIDEO_SAMPLES : IMAGE_SAMPLES).map((s, i) => (
            <div className="ah-pair" key={`${tab}-${i}`}>
              <figure
                className="ah-pair-media"
                onClick={() => setLightbox({ type: "image", src: s.product })}
              >
                <span className="ah-pair-tag">{t("home.showcase.originalProduct")}</span>
                <img src={s.product} alt="" loading="lazy" />
              </figure>
              <div className="ah-pair-arrow"><span className="ai">AI</span><span className="arr">→</span></div>
              <figure
                className="ah-pair-media"
                onClick={() =>
                  setLightbox(tab === "video" ? { type: "video", src: s.ad } : { type: "image", src: s.ad })
                }
              >
                <span className="ah-pair-tag accent">
                  {tab === "video" ? t("home.showcase.adsVideo") : t("home.showcase.adsImage")}
                </span>
                {tab === "video" ? (
                  <>
                    <video src={s.ad} muted loop autoPlay playsInline preload="metadata" />
                    <span className="ah-pair-play" aria-hidden="true">▶</span>
                  </>
                ) : (
                  <img src={s.ad} alt="" loading="lazy" />
                )}
              </figure>
            </div>
          ))}
        </div>
        <Link href={tab === "video" ? "/videos" : "/images"} className="ah-viewmore">
          {t("home.showcase.viewMore")} →
        </Link>
      </section>

      {/* ── Why E-commerce Sellers Love It ── */}
      <section className="ah-container ah-section">
        <h2 className="ah-h2">{t("home.why.title")}</h2>
        <div className="ah-why">
          {WHY.map((w) => (
            <div className="ah-wcard" key={w.tk}>
              <div className="ah-wicon"><WhyIcon name={w.name} /></div>
              <div className="ah-wtitle">{t(w.tk)}</div>
              <div className="ah-wbar" />
            </div>
          ))}
        </div>
      </section>

      {/* ── Stats ── */}
      <section className="ah-container ah-section-last">
        <div className="ah-stats">
          <div className="ah-trust">
            <div className="t1">{t("home.stats.trusted")}</div>
            <div className="t2">
              <span className="stars">★★★★★</span>
              <span><strong>4.9 / 5</strong> {t("home.stats.fromUsers")}</span>
            </div>
          </div>
          <div className="ah-stat">
            <div className="num">10W+</div>
            <div className="lbl">{t("home.stats.assetsGenerated")}</div>
          </div>
          <div className="ah-stat">
            <div className="num">3 mins</div>
            <div className="lbl">{t("home.stats.avgTime")}</div>
          </div>
          <div className="ah-stat">
            <div className="num">98%</div>
            <div className="lbl">{t("home.stats.satisfaction")}</div>
          </div>
        </div>
      </section>

      {/* 样例点击放大:图片放大查看;视频带声播放(用户点击即手势,允许有声自动播放) */}
      {lightbox && (
        <div className="ah-light" onClick={() => setLightbox(null)}>
          <button className="ah-light-x" type="button" aria-label="Close" onClick={() => setLightbox(null)}>×</button>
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
