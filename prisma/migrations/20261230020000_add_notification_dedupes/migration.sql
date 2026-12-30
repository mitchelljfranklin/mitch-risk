CREATE TABLE "notification_dedupes" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sentTo" TEXT NOT NULL,
    "subject" TEXT,
    "dedupeKey" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_dedupes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_dedupes_assessmentId_type_sentTo_dedupeKey_key" ON "notification_dedupes"("assessmentId", "type", "sentTo", "dedupeKey");

CREATE INDEX "notification_dedupes_assessmentId_type_sentTo_idx" ON "notification_dedupes"("assessmentId", "type", "sentTo");

ALTER TABLE "notification_dedupes" ADD CONSTRAINT "notification_dedupes_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "notification_dedupes" ("id", "assessmentId", "type", "sentTo", "subject", "dedupeKey", "status", "sentAt")
SELECT DISTINCT ON ("assessmentId", "sentTo")
    "id",
    "assessmentId",
    'ESCALATION',
    "sentTo",
    "subject",
    '',
    "status",
    "sentAt"
FROM "notification_logs"
WHERE "type" = 'ESCALATION' AND "assessmentId" IS NOT NULL
ORDER BY "assessmentId", "sentTo", "sentAt" DESC
ON CONFLICT ("assessmentId", "type", "sentTo", "dedupeKey") DO NOTHING;
