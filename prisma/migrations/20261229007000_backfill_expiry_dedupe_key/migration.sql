UPDATE "notification_logs"
SET "dedupeKey" = "subject"
WHERE "type" = 'EXPIRY'
  AND "dedupeKey" IS NULL
  AND ("subject" LIKE 'cert:%' OR "subject" LIKE 'contract:%');
