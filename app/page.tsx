// 首页按域名分流(server component):
//   ads.videodreamina.ai → AdsHome(新版落地页,样式在 ads-landing.css)
//   videodreamina.ai / www → MainHome(原首页,样式在 landing.css)
// 两个域名 nginx 都反代到同一个 Next(3002)且透传 Host,所以在应用层分流即可,
// 无需改 nginx / 起第二个进程。layout 本来就读 cookies(),整棵树是 dynamic 渲染,
// 这里再读 headers() 不会额外增加成本。
//
// 预览:任意域名加 ?home=ads / ?home=main 可强制指定版本,方便上线前在主域验收。

import { headers } from "next/headers";
import AdsHome from "./_home/AdsHome";
import MainHome from "./_home/MainHome";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const force = typeof sp.home === "string" ? sp.home : undefined;
  if (force === "ads") return <AdsHome />;
  if (force === "main") return <MainHome />;

  const host = (await headers()).get("host") ?? "";
  // 去掉端口,只比对主机名;子域前缀匹配以兼容将来的 ads-staging 之类
  const hostname = host.split(":")[0].toLowerCase();
  const isAds = hostname === "ads.videodreamina.ai" || hostname.startsWith("ads.");

  return isAds ? <AdsHome /> : <MainHome />;
}
