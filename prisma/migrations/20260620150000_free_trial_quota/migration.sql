-- 免费试用配额:每账号一次性 1 视频 + 6 图片(无订阅时可用,用完需购买套餐)。
ALTER TABLE "User" ADD COLUMN "freeVideosUsed" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "freeImagesUsed" INTEGER NOT NULL DEFAULT 0;
