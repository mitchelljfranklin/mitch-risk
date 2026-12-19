# PDF reports

Mitch‑Risk exposes printable PDF reports from the screens where the underlying data is managed. Every report is generated server-side with localized fonts, dates, and labels, and downloads through an authenticated endpoint rate-limited to 10 reports per minute.

## Report catalogue and permissions

| Report | Where to download | Endpoint | Required permission | Extra data gating |
| --- | --- | --- | --- | --- |
| Portfolio risk report | Portfolio overview | `GET /api/dashboard/report` | `vendors:view` | Assessment sections require `assessments:view`; otherwise only vendor register, obligations, and notes are included. |
| Vendor risk profile | Vendor detail | `GET /api/vendors/{vendorId}/report` | `vendors:view` | Assessment history, findings, and framework compliance require `assessments:view`. Vendor details, certifications, and notes are always included. |
| Audit evidence pack | Assessment detail (submitted, under review, or completed) | `GET /api/assessments/{assessmentId}/evidence-pack` | `assessments:view` | — |
| Framework compliance and gaps | Frameworks list and Frameworks → Gaps | `GET /api/reports/frameworks` | `frameworks:view` and `assessments:view` | Button is hidden without `assessments:view`; endpoint returns 403. |
| Risk register report | Risk register header (Findings view) | `GET /api/reports/risk-register` | `assessments:view` | Supports the active `status`, `severity`, and `vendorId` filters. Hidden in the Customer responsibilities view, which has no findings PDF. |
| Certificates, contracts and reassessments | Portfolio overview | `GET /api/reports/obligations` | `vendors:view` | Reassessments require `assessments:view`; otherwise the reassessment section is omitted. |
| Assessment operations report | Assessments list | `GET /api/reports/assessment-operations` | `assessments:view` | — |
| Vendor framework compliance report | Vendor framework view | `GET /api/vendors/{vendorId}/frameworks/{frameworkId}/report` | `vendors:view` | — |
| Assessment report | Assessment detail | `GET /api/assessments/{assessmentId}/pdf` | `assessments:view` | Available for submitted, under-review, and completed assessments |

Reports use semantic status colours for workflow state and the fixed RAG palette for scores, compliance, severity, and risk. Covers, headers, footers, PDF metadata, and methodology notes use the organisation name configured in **Admin → General**. Reports are produced in the request locale, using the bundled Noto font families and right-to-left layout for Arabic.

## Vendor risk profile

The vendor profile summarises contact and ownership details, inherent risk, service description, data sensitivity, contract dates and value, geographic risk, tags, notes, certifications with expiry status, overall score and last assessed date, plus vendor-wide customer responsibility progress and actions. With `assessments:view`, it adds the next review date, assessment and open-findings counts, trend direction, the full assessment history (status, submitted/due dates, template, and score), framework compliance using each framework's latest assessment (or not scored / no data when none applies) with total domain control counts, and findings with severity, status, controls, creation date, resolution notes, resolved date and resolver.

## Audit evidence pack

The audit evidence pack is built for external reviewers and is available for submitted, under-review, and completed assessments. It records the assessment details, response summary and review outcomes, every response with its answer, weight, compliance and reviewer decision/note, attached evidence metadata, findings with resolution history, comments with author, reply threading, and visibility (including internal-only comments, clearly labelled), and notes clarifying that evidence files remain in authenticated storage rather than being embedded in the PDF.

## Framework compliance and gaps

The portfolio-wide framework report lists every framework with mapped and unmapped control counts, assessed vendors and controls, and overall compliance. Each framework then has a domain-level compliance table, a control-level compliance table using the latest assessment per vendor, and the list of unmapped controls that cannot yet be scored from questionnaires.

## Vendor framework compliance report

The vendor framework report uses framework-specific weighted compliance from the selected framework's latest assessment (falling back to not scored when none applies), shows total and assessed control counts, the domain compliance table with total domain control counts, and the per-control compliance heatmap. It uses the shared PDF report kit, organisation footer, generated date, and localized labels/fonts.

## Assessment report

The assessment report is available for submitted, under-review, and completed assessments. It records the vendor name/contact/tier, template and reviewer, due and actual completion dates, score and vendor-wide customer responsibility summary, responses with section titles and formatted answers using stored per-question score percentages, and findings with severity-accented status, resolution note, resolved date and resolver.

## Risk register report

The risk register report opens with **Total findings**, **Open** (with a critical-open note), **Remediated**, and **Risk accepted** counts plus an open-by-severity breakdown, then lists matching findings in a single table sorted by priority (open first, then severity, then newest; not grouped by vendor) with vendor, assessment, control codes, severity, status, creation date, age while open, resolved date (shown under the creation date for resolved findings), and resolution notes (including resolver when recorded). It accepts only `status`, `severity`, and `vendorId` filters (rejecting invalid values with `400`); `vendorId` is applied only when the caller has `vendors:view`, and the report always uses priority order regardless of the Findings view's active sort. Customer responsibility actions are not included in this findings report (the download action is hidden in the Customer responsibilities view); they are available in the vendor risk profile PDF and single-vendor CSV. The download action sits in the Risk register page header and is hidden while the Customer responsibilities view is selected.

## Certificates, contracts and reassessments

This obligations schedule lists certifications and contract renewals that are overdue or due within the next 60 days, plus reassessments with a scheduled next-review date due in the next 60 days or already overdue when the caller has `assessments:view`.

## Assessment operations report

The operations report summary covers **Total**, **Overdue**, **Awaiting vendor** (`SENT`), **In progress**, **Under review** (which sums `SUBMITTED` and `UNDER_REVIEW`), and **Completed (last 12 months)**. It includes a status breakdown, overdue assessments with days overdue, an awaiting-vendor-action table that includes both `SENT` and non-overdue `IN_PROGRESS` assessments with progress, submitted or under-review assessments with reviewer, and assessments completed in the last 12 months with scores.

## Scheduled portfolio board pack

Admins can configure **Admin → Scheduling → Email scheduled portfolio board pack**. When enabled with a valid recipient list, the built-in scheduler (or `/api/cron/run`) sends the full portfolio risk report as a PDF attachment (using the organization's default locale) on a weekly or monthly UTC schedule. The board pack includes assessment sections but omits the internal failed-email metric. Delivery is recorded in the email tracking log as **Portfolio board pack**; recipients already delivered on the scheduled day are skipped on retries, while failed recipients are retried on the next scheduler tick. SMTP must be configured. Configuration requires `settings:manage`, `assessments:view`, and `vendors:view`; the section is hidden unless all three permissions are held.
