ALTER TABLE "vendors" ADD COLUMN "internalKey" TEXT;

UPDATE "vendors"
SET "internalKey" = 'internal'
WHERE "id" = (
  SELECT "id"
  FROM "vendors"
  WHERE "name" = 'My Organization'
    AND "contactEmail" IN ('internal@local.invalid', 'internal@local')
  ORDER BY "createdAt" ASC
  LIMIT 1
);

CREATE UNIQUE INDEX "vendors_internalKey_key" ON "vendors"("internalKey");
