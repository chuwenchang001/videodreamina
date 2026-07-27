import "dotenv/config";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { randomUUID } from "node:crypto";
import { TosClient } from "@volcengine/tos-sdk";
import sharp from "sharp";

// 常见图片扩展名 → contentType
const IMAGE_CONTENT_TYPE: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

// TOS 配置全部从环境变量读。任一缺失即视为"未配置",上层会优雅回退。
export function isTosConfigured(): boolean {
  return Boolean(
    process.env.TOS_REGION &&
      process.env.TOS_ENDPOINT &&
      process.env.TOS_BUCKET &&
      process.env.TOS_ACCESS_KEY &&
      process.env.TOS_SECRET_KEY
  );
}

export const TOS_BUCKET = process.env.TOS_BUCKET ?? "";
const TOS_ENDPOINT = process.env.TOS_ENDPOINT ?? "";

let _client: TosClient | null = null;
function getClient(): TosClient {
  if (!isTosConfigured()) {
    throw new Error(
      "TOS 未配置:需要 TOS_REGION / TOS_ENDPOINT / TOS_BUCKET / TOS_ACCESS_KEY / TOS_SECRET_KEY"
    );
  }
  if (!_client) {
    _client = new TosClient({
      accessKeyId: process.env.TOS_ACCESS_KEY!,
      accessKeySecret: process.env.TOS_SECRET_KEY!,
      region: process.env.TOS_REGION!,
      endpoint: TOS_ENDPOINT,
    });
  }
  return _client;
}

// 拼一个对象的访问 URL(公有读 bucket 直接可用;私有 bucket 需改用预签名)
export function buildObjectUrl(key: string): string {
  return `https://${TOS_BUCKET}.${TOS_ENDPOINT}/${key}`;
}

// 下载远程 URL 的内容并上传到 TOS,返回持久化的 key + url + 大小。
export async function uploadFromUrl(
  sourceUrl: string,
  key: string,
  contentType = "video/mp4"
): Promise<{ key: string; url: string; sizeBytes: number }> {
  const client = getClient();

  const res = await fetch(sourceUrl);
  if (!res.ok) {
    throw new Error(`下载源文件失败 ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());

  await client.putObject({
    bucket: TOS_BUCKET,
    key,
    body: buf,
    contentType,
  });

  return { key, url: buildObjectUrl(key), sizeBytes: buf.length };
}

// 上传内存中的字节到 TOS(HTTP multipart 上传走这里),返回 key + url + 大小。
export async function uploadBuffer(
  buf: Buffer,
  key: string,
  contentType = "application/octet-stream"
): Promise<{ key: string; url: string; sizeBytes: number }> {
  const client = getClient();
  await client.putObject({ bucket: TOS_BUCKET, key, body: buf, contentType });
  return { key, url: buildObjectUrl(key), sizeBytes: buf.length };
}

// 上传本地文件到 TOS,返回持久化的 key + url + 大小。
export async function uploadFile(
  localPath: string,
  key: string,
  contentType?: string
): Promise<{ key: string; url: string; sizeBytes: number }> {
  const buf = await readFile(localPath);
  const ct =
    contentType ??
    IMAGE_CONTENT_TYPE[extname(localPath).toLowerCase()] ??
    "application/octet-stream";
  return uploadBuffer(buf, key, ct);
}

// 给上传的产品图片生成一个对象 key(保留原扩展名)。
export function productImageKey(filename?: string): string {
  const ext = (filename ? extname(filename).toLowerCase() : "") || ".jpg";
  return `product-images/${randomUUID()}${ext}`;
}

// 根据文件名扩展名猜测图片 contentType。
export function guessImageContentType(filename?: string): string {
  return IMAGE_CONTENT_TYPE[extname(filename ?? "").toLowerCase()] ?? "image/jpeg";
}

// 便捷:上传产品图片(自动生成 key),返回公网可访问 URL,供 Skill1 输入透传。
export async function uploadProductImage(
  localPath: string
): Promise<{ key: string; url: string; sizeBytes: number }> {
  const ext = extname(localPath).toLowerCase() || ".jpg";
  const key = `product-images/${randomUUID()}${ext}`;
  return uploadFile(localPath, key);
}

// 视频模型(Ark Seedance)能直接读取的图片格式。其它(bmp/gif/tiff/未知)一律转 PNG,
// 否则 Ark 取图时报 InvalidParameter "resource not found"。
const VIDEO_SAFE_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const VIDEO_SAFE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

// 按 magic number 嗅探真实图片格式(文件名/扩展名不可信:用户常把 PNG 命名成 .bmp 等)。
export function sniffImageType(
  buf: Buffer
): { ext: string; contentType: string } | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  )
    return { ext: ".png", contentType: "image/png" };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return { ext: ".jpg", contentType: "image/jpeg" };
  if (
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  )
    return { ext: ".webp", contentType: "image/webp" };
  if (buf.length >= 4 && buf.toString("ascii", 0, 3) === "GIF")
    return { ext: ".gif", contentType: "image/gif" };
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d)
    return { ext: ".bmp", contentType: "image/bmp" };
  if (
    buf.length >= 4 &&
    ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a))
  )
    return { ext: ".tiff", contentType: "image/tiff" };
  return null;
}

// 规范化产品图:按真实字节决定格式;视频模型不支持的格式(含识别失败)统一用 sharp 转 PNG。
// 返回可直接上传的 buffer + 正确的 ext/contentType,确保 Ark 视频模型一定能取到合法图片资源。
export async function normalizeProductImage(
  input: Buffer
): Promise<{ buf: Buffer; ext: string; contentType: string }> {
  const sniff = sniffImageType(input);
  if (sniff && VIDEO_SAFE_CONTENT_TYPES.has(sniff.contentType)) {
    return { buf: input, ext: sniff.ext, contentType: sniff.contentType };
  }
  const png = await sharp(input).png().toBuffer();
  return { buf: png, ext: ".png", contentType: "image/png" };
}

// 便捷:规范化 + 上传产品图,返回视频模型可安全读取的公网 URL。
export async function uploadProductImageBuffer(
  raw: Buffer
): Promise<{ key: string; url: string; sizeBytes: number; contentType: string }> {
  const { buf, ext, contentType } = await normalizeProductImage(raw);
  const key = `product-images/${randomUUID()}${ext}`;
  const r = await uploadBuffer(buf, key, contentType);
  return { ...r, contentType };
}

// 确保一个图片 URL 对视频模型可安全读取:扩展名已是安全格式则原样返回;
// 否则下载 → 规范化(转 PNG)→ 重新上传到 TOS,返回新 URL。
// 用于视频生成前兜底历史/外部传入的非安全图(如 .bmp),避免 Ark 取图失败。
export async function ensureVideoSafeImageUrl(url: string): Promise<string> {
  const ext = extname(new URL(url).pathname).toLowerCase();
  if (VIDEO_SAFE_EXTS.has(ext)) return url;
  if (!isTosConfigured()) return url; // 未配 TOS 无法转存,只能原样返回
  const res = await fetch(url);
  if (!res.ok) throw new Error(`下载参考图失败 ${res.status}: ${url}`);
  const raw = Buffer.from(await res.arrayBuffer());
  const { url: safeUrl } = await uploadProductImageBuffer(raw);
  return safeUrl;
}
