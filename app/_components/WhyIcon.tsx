// 「Why E-commerce Sellers Love It」每个亮点的示意图标(白色线性图标,放在渐变方块里)。
const P = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export default function WhyIcon({ name }: { name: string }) {
  switch (name) {
    // AI 模特图:人像 + 火花
    case "model":
      return (
        <svg {...P}>
          <circle cx="11" cy="8" r="3.2" />
          <path d="M4.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
          <path d="M19 3.5l.7 1.8 1.8.7-1.8.7L19 8.5l-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" stroke="none" />
        </svg>
      );
    // 场景图 & 海报:图片 + 太阳/山
    case "poster":
      return (
        <svg {...P}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.3" cy="9" r="1.5" />
          <path d="M3.5 16.5l4.8-4.5 3.4 3 3.2-2.7 5.6 5.2" />
        </svg>
      );
    // 广告视频:播放
    case "video":
      return (
        <svg {...P}>
          <rect x="3" y="5" width="18" height="14" rx="3.5" />
          <path d="M10 9.1l4.6 2.9L10 14.9z" fill="currentColor" stroke="none" />
        </svg>
      );
    // 多语言:地球
    case "lang":
      return (
        <svg {...P}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3c2.6 2.7 3.9 5.8 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.8-3.9-9S9.4 5.7 12 3z" />
        </svg>
      );
    // 多平台:显示器 + 手机
    case "platform":
      return (
        <svg {...P}>
          <rect x="2.5" y="4.5" width="12.5" height="9.5" rx="1.6" />
          <path d="M6 17.5h6" />
          <path d="M8.7 14v3.5" />
          <rect x="16" y="9" width="5.5" height="11" rx="1.4" />
          <path d="M18.4 17.6h0.8" />
        </svg>
      );
    // 一键发布:云上传
    case "publish":
      return (
        <svg {...P}>
          <path d="M7 18a4.3 4.3 0 0 1-.8-8.53 5.5 5.5 0 0 1 10.65-1.2A3.8 3.8 0 0 1 17.3 18z" />
          <path d="M12 20v-7" />
          <path d="M9.4 14.8L12 12.1l2.6 2.7" />
        </svg>
      );
    default:
      return null;
  }
}
