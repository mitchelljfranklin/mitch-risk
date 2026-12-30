-- Follow-up to 20261229003000_unique_null_cert_responsibility_actions.
-- That migration is kept byte-for-byte unchanged to avoid checksum/history
-- drift. This migration carries the non-destructive dedupe repair for any
-- legacy duplicate null-certification actions that remain: keep the most
-- advanced/latest action, merge notes and assignment/completion fields into
-- it, and re-link attachments so stored evidence is preserved instead of
-- orphaned. It is idempotent when uniqueness is already enforced.
WITH ranked_null_cert_actions AS (
  SELECT
    "id",
    FIRST_VALUE("id") OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY
        CASE "status"
          WHEN 'COMPLETED' THEN 4
          WHEN 'NOT_APPLICABLE' THEN 3
          WHEN 'IN_PROGRESS' THEN 2
          ELSE 1
        END DESC,
        "updatedAt" DESC,
        "createdAt" DESC,
        "id" ASC
    ) AS survivor_id,
    ROW_NUMBER() OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY
        CASE "status"
          WHEN 'COMPLETED' THEN 4
          WHEN 'NOT_APPLICABLE' THEN 3
          WHEN 'IN_PROGRESS' THEN 2
          ELSE 1
        END DESC,
        "updatedAt" DESC,
        "createdAt" DESC,
        "id" ASC
    ) AS row_number
  FROM "customer_responsibility_actions"
  WHERE "certificationId" IS NULL
)
UPDATE "attachments" AS attachment
SET "entityId" = ranked.survivor_id
FROM ranked_null_cert_actions AS ranked
WHERE ranked.row_number > 1
  AND attachment."entityType" = 'CustomerResponsibilityAction'
  AND attachment."entityId" = ranked."id";

WITH ranked_null_cert_actions AS (
  SELECT
    "id",
    "assignedToId",
    "notes",
    "completedAt",
    "createdAt",
    "updatedAt",
    FIRST_VALUE("id") OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY
        CASE "status"
          WHEN 'COMPLETED' THEN 4
          WHEN 'NOT_APPLICABLE' THEN 3
          WHEN 'IN_PROGRESS' THEN 2
          ELSE 1
        END DESC,
        "updatedAt" DESC,
        "createdAt" DESC,
        "id" ASC
    ) AS survivor_id,
    ROW_NUMBER() OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY
        CASE "status"
          WHEN 'COMPLETED' THEN 4
          WHEN 'NOT_APPLICABLE' THEN 3
          WHEN 'IN_PROGRESS' THEN 2
          ELSE 1
        END DESC,
        "updatedAt" DESC,
        "createdAt" DESC,
        "id" ASC
    ) AS row_number
  FROM "customer_responsibility_actions"
  WHERE "certificationId" IS NULL
),
distinct_notes AS (
  SELECT
    survivor_id,
    "notes",
    MIN("createdAt") AS first_created_at,
    MIN("id") AS first_id
  FROM ranked_null_cert_actions
  WHERE "notes" IS NOT NULL
    AND btrim("notes") <> ''
  GROUP BY survivor_id, "notes"
),
merged_notes AS (
  SELECT
    survivor_id,
    string_agg(
      "notes",
      E'\n\n'
      ORDER BY first_created_at ASC, first_id ASC
    ) AS "notes"
  FROM distinct_notes
  GROUP BY survivor_id
),
merged_assignees AS (
  SELECT DISTINCT ON (survivor_id)
    survivor_id,
    "assignedToId"
  FROM ranked_null_cert_actions
  WHERE "assignedToId" IS NOT NULL
  ORDER BY survivor_id, row_number ASC
),
merged_completed_at AS (
  SELECT survivor_id, MAX("completedAt") AS "completedAt"
  FROM ranked_null_cert_actions
  GROUP BY survivor_id
),
merged_updated_at AS (
  SELECT survivor_id, MAX("updatedAt") AS "updatedAt"
  FROM ranked_null_cert_actions
  GROUP BY survivor_id
)
UPDATE "customer_responsibility_actions" AS action
SET
  "notes" = merged_notes."notes",
  "assignedToId" = COALESCE(
    action."assignedToId",
    merged_assignees."assignedToId"
  ),
  "completedAt" = COALESCE(
    action."completedAt",
    merged_completed_at."completedAt"
  ),
  "updatedAt" = GREATEST(
    action."updatedAt",
    merged_updated_at."updatedAt"
  )
FROM ranked_null_cert_actions AS survivor
LEFT JOIN merged_notes
  ON merged_notes.survivor_id = survivor.survivor_id
LEFT JOIN merged_assignees
  ON merged_assignees.survivor_id = survivor.survivor_id
LEFT JOIN merged_completed_at
  ON merged_completed_at.survivor_id = survivor.survivor_id
LEFT JOIN merged_updated_at
  ON merged_updated_at.survivor_id = survivor.survivor_id
WHERE action."id" = survivor."id"
  AND survivor.row_number = 1;

WITH ranked_null_cert_actions AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "vendorId", "frameworkName", "controlCode"
      ORDER BY
        CASE "status"
          WHEN 'COMPLETED' THEN 4
          WHEN 'NOT_APPLICABLE' THEN 3
          WHEN 'IN_PROGRESS' THEN 2
          ELSE 1
        END DESC,
        "updatedAt" DESC,
        "createdAt" DESC,
        "id" ASC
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

CREATE UNIQUE INDEX IF NOT EXISTS "customer_responsibility_actions_null_cert_key"
  ON "customer_responsibility_actions"("vendorId", "frameworkName", "controlCode")
  WHERE "certificationId" IS NULL;
