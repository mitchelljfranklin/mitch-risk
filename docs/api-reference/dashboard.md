# API — Dashboard

Retrieve aggregated portfolio metrics for the dashboard.

## Endpoints

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| `GET` | `/api/v1/dashboard` | `vendors:view` (+ `assessments:view` for assessment/finding metrics) | Portfolio metrics aggregation |
| `GET` | `/api/dashboard/report` | `vendors:view` | Download portfolio PDF report (assessment sections require `assessments:view`) ([Reports](./reports)) |
| `GET` | `/api/reports/obligations` | `vendors:view` | Download certificates, contracts and reassessments PDF (reassessments require `assessments:view`) ([Reports](./reports)) |

## Response

The summary endpoint returns aggregated data across all vendors and assessments. Fields are permission-scoped:

- **With `vendors:view`** — `vendorCount`, `averageScore`, `scoreDistribution`, `riskByTier`, `vendorsByTier`, `vendorTrend`, per-vendor identity/score fields (`id`, `name`, `tier`, `overallScore`, `lastAssessedAt`), `customerResponsibilitySummary`, and `attentionGroups.belowThreshold` (from vendor scores). Failed-email fields require **Settings: manage**.
- **Additionally with `assessments:view`** — `openFindings`, `topDeficientControls`, `assessmentStatusCounts`, `portfolioScoreTrend`, `findingTrend`, `scoreTrend`, per-vendor `assessmentCount`/`overdueCount`/`latestAssessmentTitle`/`latestAssessmentDate`, and the assessment attention categories (`unreviewed`, `overdueAssessments`, `reassessments`, `clarifications`) plus their triage lists and overdue attention group.

Without **Assessments: view**, the assessment/finding detail fields listed above are zeroed, null, or empty arrays; vendor-level score metrics remain available with `vendors:view`, and `needsAttention` counts only remaining categories (below-threshold vendors and, with **Settings: manage**, failed emails). Within the response:

- **Score distribution** — RAG breakdown (green/amber/red/unscored counts)
- **Findings** — `openFindings`, the count of currently open findings
- **Top deficient controls** — most frequently non-compliant mapped controls in each vendor's latest assessment, including framework and domain
- **Vendor rows** — each vendor's tier, score, last assessed date, assessment count, overdue count, and latest assessment metadata
- **Risk by tier** — green/amber/red/unscored vendor counts and totals per risk tier
- **Average score** — portfolio-wide average compliance score from each vendor's latest scored assessment, plus a score trend
- **Assessment status counts** — counts per lifecycle status plus a dynamic overdue count
- **Needs attention** — total open attention items across unreviewed submissions, overdue assessments, vendors below the amber score threshold, reassessments due or overdue in the next 60 days, and clarifications awaiting vendors; failed emails in the last 24 hours are included only when the caller also has **Settings: manage** permission (matching the permission-scoped Portfolio overview card). `attentionGroups` includes the triage lists behind each category: unreviewed submissions, overdue assessments, below-threshold vendors, clarifications awaiting vendor, and failed emails. Unreviewed and clarification lists are empty unless the caller has **Assessments: view**; failed emails are empty unless the caller has **Settings: manage**
- **Customer responsibility summary** — portfolio-level responsibility action counts and completion progress

## Example

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/dashboard
```

> Full request/response schemas are available in the Swagger UI at `/docs` on your running instance.
