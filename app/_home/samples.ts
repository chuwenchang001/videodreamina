// 落地页 showcase 素材。
//
// 仓库不含任何真实素材:默认全部走 public/samples/placeholder.svg 占位图。
// 要展示自己的样例,把素材传到任意可公开访问的存储(对象存储 / CDN / public 目录),
// 再配置 NEXT_PUBLIC_ASSET_BASE(不带结尾斜杠),例如:
//   NEXT_PUBLIC_ASSET_BASE=https://cdn.example.com/showcase
// 然后按下面的文件名放置素材,或直接改这里的路径。

const BASE = process.env.NEXT_PUBLIC_ASSET_BASE?.replace(/\/+$/, "") ?? "";

export const PLACEHOLDER = "/samples/placeholder.svg";

// 配了 BASE 就拼真实地址,没配则回退占位图。
const asset = (name: string) => (BASE ? `${BASE}/${name}` : PLACEHOLDER);

// 视频没配 BASE 时返回 undefined:<video> 无 src 只显示 poster 占位图,不会报错。
const video = (name: string) => (BASE ? `${BASE}/${name}` : undefined);

// 每组「原始产品图 → 生成的广告」
export const VIDEO_SAMPLES = [
  { product: asset("sample-product-1.jpg"), ad: video("sample-ad-video-1.mp4") },
  { product: asset("sample-product-2.jpg"), ad: video("sample-ad-video-2.mp4") },
  { product: asset("sample-product-3.jpg"), ad: video("sample-ad-video-3.mp4") },
];

export const IMAGE_SAMPLES = [
  { product: asset("sample-product-1.jpg"), ad: asset("sample-ad-image-1.png") },
  { product: asset("sample-product-2.jpg"), ad: asset("sample-ad-image-2.png") },
  { product: asset("sample-product-3.jpg"), ad: asset("sample-ad-image-3.png") },
];

// Hero 右侧流程演示:同一件产品贯穿「产品图 → AI → 广告图 → 广告视频」。
export const FLOW = {
  product: asset("sample-product-3.jpg"),
  adImage: asset("sample-ad-image-3.png"),
  adVideo: video("sample-ad-video-3.mp4"),
};
