-- Existing scored assessments may retain scores, response compliance, and
-- findings from before hidden conditional responses were excluded. Mark a
-- one-time pending rescore so the scheduler or admin retry backfills them.
INSERT INTO "app_settings" ("id", "category", "key", "value", "isSecret", "updatedAt")
SELECT
    'backfill_hidden_question_rescore_pending',
    'scoring',
    'scoring.rescorePending',
    'true'::jsonb,
    false,
    CURRENT_TIMESTAMP(3)
WHERE EXISTS (
    SELECT 1
    FROM "assessments"
    WHERE "status" IN ('SUBMITTED', 'UNDER_REVIEW', 'COMPLETED')
)
AND NOT EXISTS (
    SELECT 1
    FROM "app_settings"
    WHERE "key" = 'maintenance.hiddenQuestionRescoreBackfill'
)
ON CONFLICT ("key") DO UPDATE
SET
    "value" = EXCLUDED."value",
    "category" = EXCLUDED."category",
    "isSecret" = EXCLUDED."isSecret",
    "updatedAt" = EXCLUDED."updatedAt";

INSERT INTO "app_settings" ("id", "category", "key", "value", "isSecret", "updatedAt")
VALUES (
    'backfill_hidden_question_rescore_sentinel',
    'maintenance',
    'maintenance.hiddenQuestionRescoreBackfill',
    'true'::jsonb,
    false,
    CURRENT_TIMESTAMP(3)
)
ON CONFLICT ("key") DO NOTHING;
