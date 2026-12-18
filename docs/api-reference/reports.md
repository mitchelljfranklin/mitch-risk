# API — Reports

Authenticated report endpoints return PDF binaries (`application/pdf`) with an attachment filename. A caller must hold the listed permissions; missing permissions return `403`. Authentication and permission checks run before request validation and report rate limiting, and requests are rate-limited to 10 reports per minute per user or API key (with `Retry-After` on `429`). Report-specific data is further scoped by permissions where noted.

## Endpoints

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/dashboard/report` | `vendors:view` | Portfolio risk report; assessment sections require `assessments:view` |
| `GET` | `/api/vendors/{vendorId}/report` | `vendors:view` | Vendor risk profile (inherent risk, certifications, customer responsibility summary/actions); assessment sections (next review, full assessment history, findings, framework compliance) require `assessments:view` |
| `GET` | `/api/assessments/{assessmentId}/evidence-pack` | `assessments:view` | Audit evidence pack for a submitted, under-review, or completed assessment |
| `GET` | `/api/assessments/{assessmentId}/pdf` | `assessments:view` | Assessment report for a submitted, under-review, or completed assessment (404 for draft, sent, or in-progress) |
| `GET` | `/api/vendors/{vendorId}/frameworks/{frameworkId}/report` | `vendors:view` and `assessments:view` | Vendor framework compliance report (framework-specific weighted compliance, latest assessment, total/assessed controls, domain control counts) |
| `GET` | `/api/reports/frameworks` | `frameworks:view` and `assessments:view` | Portfolio-wide framework compliance and gaps |
| `GET` | `/api/reports/risk-register` | `assessments:view` | Findings-only risk register report (customer responsibility actions are excluded; available in vendor report/export) |
| `GET` | `/api/reports/obligations` | `vendors:view` | Certificates, contracts and reassessments due/overdue in the next 60 days; reassessments require `assessments:view` |
| `GET` | `/api/reports/assessment-operations` | `assessments:view` | Assessment operations report |

## Risk register query parameters

| Parameter | Type | Description |
|---|---|---|
| `status` | string | `OPEN`, `REMEDIATED`, or `RISK_ACCEPTED` |
| `severity` | string | `CRITICAL`, `HIGH`, `MEDIUM`, or `LOW` |
| `vendorId` | string | Restrict to one vendor; ignored unless the caller has `vendors:view` |

Invalid query values return `400 { "error": "Invalid query" }` after authentication and permission checks.

## Response codes

| Status | Meaning |
|---|---|
| `200` | PDF report |
| `400` | Invalid query parameters |
| `401` | Not authenticated |
| `403` | Missing required permission |
| `404` | Vendor or assessment not found (portfolio reports do not 404; risk-register returns an empty report for an unknown `vendorId`), or the assessment is not reportable (draft/sent/in-progress) |
| `429` | Rate limit exceeded |
| `500` | Report generation failed |

> Full schemas are available in Swagger UI at `/docs` on your instance.
