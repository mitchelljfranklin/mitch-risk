UPDATE "vendors" AS vendor
SET
  "overallScore" = latest.score,
  "lastAssessedAt" = COALESCE(latest."submittedAt", latest."completedAt", latest."createdAt")
FROM (
  SELECT DISTINCT ON ("vendorId")
    "vendorId",
    score,
    "submittedAt",
    "completedAt",
    "createdAt"
  FROM "assessments"
  WHERE "status" IN ('SUBMITTED', 'UNDER_REVIEW', 'COMPLETED')
    AND score IS NOT NULL
  ORDER BY
    "vendorId",
    COALESCE("submittedAt", "completedAt", "createdAt") DESC,
    id DESC
) AS latest
WHERE latest."vendorId" = vendor.id;

UPDATE "vendors" AS vendor
SET "overallScore" = NULL, "lastAssessedAt" = NULL
WHERE NOT EXISTS (
  SELECT 1
  FROM "assessments" AS assessment
  WHERE assessment."vendorId" = vendor.id
    AND assessment."status" IN ('SUBMITTED', 'UNDER_REVIEW', 'COMPLETED')
    AND assessment.score IS NOT NULL
);
