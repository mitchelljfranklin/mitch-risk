WITH ranked AS (
  SELECT
    id,
    (
      ROW_NUMBER() OVER (
        PARTITION BY "templateId"
        ORDER BY "order" ASC, "createdAt" ASC, id ASC
      ) - 1
    )::integer AS new_order
  FROM "sections"
)
UPDATE "sections" AS section
SET "order" = ranked.new_order
FROM ranked
WHERE section.id = ranked.id
  AND section."order" <> ranked.new_order;

WITH ranked AS (
  SELECT
    id,
    (
      ROW_NUMBER() OVER (
        PARTITION BY "sectionId"
        ORDER BY "order" ASC, "createdAt" ASC, id ASC
      ) - 1
    )::integer AS new_order
  FROM "questions"
)
UPDATE "questions" AS question
SET "order" = ranked.new_order
FROM ranked
WHERE question.id = ranked.id
  AND question."order" <> ranked.new_order;
