-- Persist the framework selected for compliance actions on each certification.
ALTER TABLE "vendor_certifications" ADD COLUMN "frameworkName" TEXT;

WITH ranked_framework_actions AS (
  SELECT
    "certificationId",
    "frameworkName",
    ROW_NUMBER() OVER (
      PARTITION BY "certificationId"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS row_number
  FROM "customer_responsibility_actions"
  WHERE "certificationId" IS NOT NULL
)
UPDATE "vendor_certifications" AS certification
SET "frameworkName" = action."frameworkName"
FROM ranked_framework_actions AS action
WHERE action."certificationId" = certification."id"
  AND action.row_number = 1;
