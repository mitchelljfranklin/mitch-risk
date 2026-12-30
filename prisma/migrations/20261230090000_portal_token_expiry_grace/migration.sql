-- Legacy active portal tokens that predate server-enforced expiry were
-- backfilled with COALESCE(sentAt, createdAt) + 30 days. Links already older
-- than 30 days at upgrade time would therefore expire immediately; give those
-- backfilled active links a one-time 30-day grace window.
UPDATE "assessments"
SET "tokenExpiresAt" = CURRENT_TIMESTAMP + INTERVAL '30 days'
WHERE "status" IN ('SENT', 'IN_PROGRESS')
  AND ("tokenHash" IS NOT NULL OR "accessToken" IS NOT NULL)
  AND "tokenExpiresAt" IS NOT NULL
  AND "tokenExpiresAt" <= CURRENT_TIMESTAMP
  AND "tokenExpiresAt" = COALESCE("sentAt", "createdAt") + INTERVAL '30 days';
