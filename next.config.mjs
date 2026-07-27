/** @type {import('next').NextConfig} */
const nextConfig = {
  // 这些重依赖只在服务端用,别打进客户端/别被错误打包。
  serverExternalPackages: [
    "@prisma/client",
    "pg-boss",
    "@volcengine/tos-sdk",
    "openai",
  ],
  // 首页(/)为 Landing 落地页;视频广告生成工具在 /videos(原 /ads,已改名)。
  // 旧链接/书签 /ads → /videos 永久重定向,避免 404。API 命名空间 /api/ads/* 不变。
  async redirects() {
    return [
      { source: "/ads", destination: "/videos", permanent: true },
    ];
  },
  // 后端源码用 ESM 的 .js 引用写法(如 "./db.js"),让 webpack 解析到对应的 .ts。
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return config;
  },
};

export default nextConfig;
