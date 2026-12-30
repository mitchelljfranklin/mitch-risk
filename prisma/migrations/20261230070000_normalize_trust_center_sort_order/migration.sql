WITH ranked AS (
  SELECT
    id,
    (
      ROW_NUMBER() OVER (
        ORDER BY "sortOrder" ASC, "createdAt" ASC, id ASC
      ) - 1
    )::integer AS new_order
  FROM "trust_center_badges"
)
UPDATE "trust_center_badges" AS item
SET "sortOrder" = ranked.new_order
FROM ranked
WHERE item.id = ranked.id
  AND item."sortOrder" <> ranked.new_order;

WITH ranked AS (
  SELECT
    id,
    (
      ROW_NUMBER() OVER (
        ORDER BY "sortOrder" ASC, "createdAt" ASC, id ASC
      ) - 1
    )::integer AS new_order
  FROM "trust_center_documents"
)
UPDATE "trust_center_documents" AS item
SET "sortOrder" = ranked.new_order
FROM ranked
WHERE item.id = ranked.id
  AND item."sortOrder" <> ranked.new_order;

WITH ranked AS (
  SELECT
    id,
    (
      ROW_NUMBER() OVER (
        ORDER BY "sortOrder" ASC, "createdAt" ASC, id ASC
      ) - 1
    )::integer AS new_order
  FROM "trust_center_subprocessors"
)
UPDATE "trust_center_subprocessors" AS item
SET "sortOrder" = ranked.new_order
FROM ranked
WHERE item.id = ranked.id
  AND item."sortOrder" <> ranked.new_order;

WITH ranked AS (
  SELECT
    id,
    (
      ROW_NUMBER() OVER (
        ORDER BY "sortOrder" ASC, "createdAt" ASC, id ASC
      ) - 1
    )::integer AS new_order
  FROM "trust_center_sections"
)
UPDATE "trust_center_sections" AS item
SET "sortOrder" = ranked.new_order
FROM ranked
WHERE item.id = ranked.id
  AND item."sortOrder" <> ranked.new_order;
