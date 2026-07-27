-- Bring Your Own Model(BYOM):账号自带 Seedance 模型。纯增量。
-- byomEnabled:管理员打的标签(允许自带模型);byomModelId/byomApiKey:账号自填的 Seedance 模型与加密后的 Key。
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "byomEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "byomModelId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "byomApiKey" TEXT;
