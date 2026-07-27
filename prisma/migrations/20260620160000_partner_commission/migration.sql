-- 分销 / 佣金模块:User 加伙伴字段,新增 CommissionConfig / CommissionEvent / Payout /
-- PartnerPayoutAccount。纯增量。并 seed 一行默认佣金配置(视频 $0.20、图片 $0.01、起结 $20)。

-- CreateEnum
CREATE TYPE "CommissionKind" AS ENUM ('VIDEO', 'IMAGE');
CREATE TYPE "CommissionStatus" AS ENUM ('PAYABLE', 'PAID');
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- AlterTable: User 加伙伴字段
ALTER TABLE "User" ADD COLUMN "isPartner" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "referralCode" TEXT;
ALTER TABLE "User" ADD COLUMN "referrerPartnerId" TEXT;
ALTER TABLE "User" ADD COLUMN "partnerSince" TIMESTAMP(3);

-- CreateTable: CommissionConfig(单例)
CREATE TABLE "CommissionConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "perVideoMinor" INTEGER NOT NULL DEFAULT 20,
    "perImageMinor" INTEGER NOT NULL DEFAULT 1,
    "minPayoutMinor" INTEGER NOT NULL DEFAULT 2000,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CommissionConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Payout
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "periodDate" TIMESTAMP(3) NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "method" TEXT,
    "providerRef" TEXT,
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateTable: CommissionEvent
CREATE TABLE "CommissionEvent" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "referredUserId" TEXT NOT NULL,
    "kind" "CommissionKind" NOT NULL,
    "count" INTEGER NOT NULL,
    "commissionMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "status" "CommissionStatus" NOT NULL DEFAULT 'PAYABLE',
    "runId" TEXT,
    "imageRunId" TEXT,
    "payoutId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommissionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable: PartnerPayoutAccount
CREATE TABLE "PartnerPayoutAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "accountRef" TEXT NOT NULL,
    "holderName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PartnerPayoutAccount_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");
CREATE INDEX "User_referrerPartnerId_idx" ON "User"("referrerPartnerId");
CREATE INDEX "Payout_partnerId_idx" ON "Payout"("partnerId");
CREATE INDEX "Payout_status_idx" ON "Payout"("status");
CREATE UNIQUE INDEX "CommissionEvent_runId_key" ON "CommissionEvent"("runId");
CREATE UNIQUE INDEX "CommissionEvent_imageRunId_key" ON "CommissionEvent"("imageRunId");
CREATE INDEX "CommissionEvent_partnerId_status_idx" ON "CommissionEvent"("partnerId", "status");
CREATE INDEX "CommissionEvent_partnerId_createdAt_idx" ON "CommissionEvent"("partnerId", "createdAt");
CREATE INDEX "CommissionEvent_referredUserId_idx" ON "CommissionEvent"("referredUserId");
CREATE UNIQUE INDEX "PartnerPayoutAccount_userId_key" ON "PartnerPayoutAccount"("userId");

-- Foreign keys
ALTER TABLE "User" ADD CONSTRAINT "User_referrerPartnerId_fkey" FOREIGN KEY ("referrerPartnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommissionEvent" ADD CONSTRAINT "CommissionEvent_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommissionEvent" ADD CONSTRAINT "CommissionEvent_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommissionEvent" ADD CONSTRAINT "CommissionEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Run"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CommissionEvent" ADD CONSTRAINT "CommissionEvent_imageRunId_fkey" FOREIGN KEY ("imageRunId") REFERENCES "ImageRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CommissionEvent" ADD CONSTRAINT "CommissionEvent_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "Payout"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PartnerPayoutAccount" ADD CONSTRAINT "PartnerPayoutAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed 默认佣金配置(updatedAt 给当前时间)
INSERT INTO "CommissionConfig" ("id","perVideoMinor","perImageMinor","minPayoutMinor","currency","updatedAt")
VALUES ('default', 20, 1, 2000, 'usd', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
