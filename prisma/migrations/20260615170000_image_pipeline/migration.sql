-- CreateEnum
CREATE TYPE "ImageRunStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ImageStepStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ImageSkillName" AS ENUM ('PRODUCT_UNDERSTANDING', 'AUDIENCE_UNDERSTANDING', 'CREATIVE_STRATEGY', 'PROMPT_ORCHESTRATION', 'IMAGE_GENERATION');

-- CreateTable
CREATE TABLE "ImageRun" (
    "id" TEXT NOT NULL,
    "status" "ImageRunStatus" NOT NULL DEFAULT 'PENDING',
    "input" JSONB,
    "stage" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ImageRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImageStep" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "skillName" "ImageSkillName" NOT NULL,
    "status" "ImageStepStatus" NOT NULL DEFAULT 'PENDING',
    "input" JSONB,
    "output" JSONB,
    "error" JSONB,
    "model" TEXT,
    "promptVersion" TEXT,
    "tokensInput" INTEGER,
    "tokensOutput" INTEGER,
    "costUsd" DECIMAL(10,6),
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ImageStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeneratedImage" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "imageType" TEXT,
    "angle" TEXT,
    "ratio" TEXT,
    "modelId" TEXT,
    "size" TEXT,
    "status" TEXT NOT NULL,
    "imageUrl" TEXT,
    "sourceUrl" TEXT,
    "templateId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GeneratedImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImageRun_status_idx" ON "ImageRun"("status");

-- CreateIndex
CREATE INDEX "ImageStep_runId_idx" ON "ImageStep"("runId");

-- CreateIndex
CREATE INDEX "ImageStep_runId_skillName_idx" ON "ImageStep"("runId", "skillName");

-- CreateIndex
CREATE INDEX "GeneratedImage_runId_idx" ON "GeneratedImage"("runId");

-- AddForeignKey
ALTER TABLE "ImageStep" ADD CONSTRAINT "ImageStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ImageRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedImage" ADD CONSTRAINT "GeneratedImage_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ImageRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

