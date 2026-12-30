-- Deduplicate legacy null-certification actions (artifacts of deleted
-- certifications) before enforcing uniqueness for the null-cert scope.
WITH ranked_null_cert_actions AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS row_number
  FROM "customer_responsibility_actions"
  WHERE "certificationId" IS NULL
),
duplicate_null_cert_actions AS (
  SELECT "id"
  FROM ranked_null_cert_actions
  WHERE row_number > 1
)
DELETE FROM "attachments"
WHERE "entityType" = 'CustomerResponsibilityAction'
  AND "entityId" IN (SELECT "id" FROM duplicate_null_cert_actions);

WITH ranked_null_cert_actions AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS row_number
  FROM "customer_responsibility_actions"
  WHERE "certificationId" IS NULL
)
DELETE FROM "customer_responsibility_actions"
WHERE "id" IN (
  SELECT "id"
  FROM ranked_null_cert_actions
  WHERE row_number > 1
);

CREATE UNIQUE INDEX "customer_responsibility_actions_null_cert_key"
  ON "customer_responsibility_actions"("vendorId", "frameworkName", "controlCode")
  WHERE "certificationId" IS NULL;
