-- Backfill legacy portal tokens that predate server-enforced expiry.
UPDATE "assessments"
SET "tokenExpiresAt" = COALESCE("sentAt", "createdAt") + INTERVAL '30 days'
WHERE "tokenExpiresAt" IS NULL
  AND ("tokenHash" IS NOT NULL OR "accessToken" IS NOT NULL);
