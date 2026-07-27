// AI Ads Studio 品牌标记:站点统一的顶导左侧 icon。
// 用上传到 public 的品牌图(Videodreamina Icon),圆角方形展示。
export default function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <img
      src="/brand-icon.png"
      width={size}
      height={size}
      alt="Videodreamina"
      style={{ display: "block", borderRadius: 8, objectFit: "cover", flexShrink: 0 }}
    />
  );
}
