-- AlterTable
ALTER TABLE "ExtractionRun" ADD COLUMN "inputTokens" INTEGER,
ADD COLUMN "outputTokens" INTEGER,
ADD COLUMN "costUsd" DECIMAL(10,6);

-- CreateIndex
CREATE INDEX "ExtractionRun_startedAt_idx" ON "ExtractionRun"("startedAt");
