-- 计费(Credits)模块:销售价表 + 账号余额/用量 + 流水台账。纯增量,不动既有数据。

-- 1) 枚举
CREATE TYPE "CreditUnit" AS ENUM ('IMAGE', 'VIDEO_SECOND');
CREATE TYPE "CreditTxnType" AS ENUM ('DEBIT_USAGE', 'CREDIT_TOPUP', 'SIGNUP_GRANT', 'ADJUSTMENT');

-- 2) User:余额 + 累计用量(冗余汇总,真相在台账)
ALTER TABLE "User" ADD COLUMN "creditsBalance" DECIMAL(18,4) NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "creditsUsed"    DECIMAL(18,4) NOT NULL DEFAULT 0;

-- 3) 销售价格表(每个计量单位一行)
CREATE TABLE "CreditPrice" (
  "unit"      "CreditUnit" NOT NULL,
  "credits"   DECIMAL(18,4) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreditPrice_pkey" PRIMARY KEY ("unit")
);

-- 4) Credits 台账
CREATE TABLE "CreditTransaction" (
  "id"           TEXT NOT NULL,
  "userId"       TEXT NOT NULL,
  "type"         "CreditTxnType" NOT NULL,
  "credits"      DECIMAL(18,4) NOT NULL,
  "balanceAfter" DECIMAL(18,4) NOT NULL,
  "runId"        TEXT,
  "imageRunId"   TEXT,
  "quantity"     DECIMAL(18,4),
  "unit"         "CreditUnit",
  "description"  TEXT,
  "metadata"     JSONB,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditTransaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CreditTransaction_runId_key" ON "CreditTransaction"("runId");
CREATE UNIQUE INDEX "CreditTransaction_imageRunId_key" ON "CreditTransaction"("imageRunId");
CREATE INDEX "CreditTransaction_userId_idx" ON "CreditTransaction"("userId");
CREATE INDEX "CreditTransaction_userId_createdAt_idx" ON "CreditTransaction"("userId", "createdAt");

ALTER TABLE "CreditTransaction" ADD CONSTRAINT "CreditTransaction_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditTransaction" ADD CONSTRAINT "CreditTransaction_runId_fkey"
  FOREIGN KEY ("runId") REFERENCES "Run"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreditTransaction" ADD CONSTRAINT "CreditTransaction_imageRunId_fkey"
  FOREIGN KEY ("imageRunId") REFERENCES "ImageRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 5) 销售价默认值(占位,owner 按实际改 credits 值)
INSERT INTO "CreditPrice" ("unit", "credits", "updatedAt") VALUES
  ('IMAGE', 10, CURRENT_TIMESTAMP),
  ('VIDEO_SECOND', 5, CURRENT_TIMESTAMP);
