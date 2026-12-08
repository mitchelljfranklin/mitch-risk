-- AlterTable
ALTER TABLE "assessments" ADD COLUMN     "completedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "assessments_reviewerId_idx" ON "assessments"("reviewerId");

-- CreateIndex
CREATE INDEX "assessments_status_completedAt_idx" ON "assessments"("status", "completedAt");

-- Backfill: completed assessments predate the field; updatedAt is the best
-- available proxy for their completion timestamp.
UPDATE "assessments"
SET "completedAt" = "updatedAt"
WHERE "status" = 'COMPLETED' AND "completedAt" IS NULL;
