-- Keep the oldest OPEN auto-finding per response before enforcing uniqueness.
WITH ranked_open_findings AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "responseId"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS row_number
  FROM "findings"
  WHERE "responseId" IS NOT NULL
    AND "status" = 'OPEN'
)
DELETE FROM "findings"
WHERE "id" IN (
  SELECT "id"
  FROM ranked_open_findings
  WHERE row_number > 1
);

CREATE INDEX "findings_responseId_idx" ON "findings"("responseId");

CREATE UNIQUE INDEX "findings_open_responseId_key"
  ON "findings"("responseId")
  WHERE "responseId" IS NOT NULL
    AND "status" = 'OPEN';
