# Portfolio overview

The **Portfolio overview** screen (`/reports/portfolio`) is the analytical and reporting companion to the dashboard. It collects the portfolio-wide views that answer how the vendor portfolio is doing and what systemic gaps need attention.

Access requires **Vendors: view**, the same as the dashboard. Sections that depend on assessments and findings are hidden unless the role also has **Assessments: view**. The **Download PDF** action and `/api/dashboard/report` retain the existing **Vendors: view** permission, so the PDF includes portfolio-level assessment and finding aggregates for any user with that permission even when those sections are hidden on the page.

## Needs attention

The top of the page groups actionable portfolio items:

- Summary pills for unreviewed submissions, clarifications awaiting vendors, and — for users who can manage settings — failed emails in the last 24 hours.
- Expandable groups for overdue assessments, vendors below the amber score threshold, and reassessments due or overdue (including those in the next 60 days).

## Portfolio charts

- **Portfolio health** — RAG distribution of vendor scores (green, amber, red, unscored), using the configured thresholds from Admin → Scoring.
- **Open findings by severity** — open findings grouped into critical, high, medium, and low.
- **Assessment status** — assessment counts by lifecycle status, including overdue assessments.
- **Risk by tier** — stacked RAG breakdown for each vendor tier.

## Highest-risk vendors and top deficient controls

- **Highest-risk vendors** — the six lowest-scoring vendors, with unassessed vendors listed last. Each row shows the latest assessment, score badge, and either an overdue badge (when the vendor has overdue assessments) or the vendor tier badge.
- **Top deficient controls** — the controls most frequently marked non-compliant across vendor assessments, with a link to the risk register.

## Certificates and contracts

The **Certificates & contracts** section lists vendor certifications and contract renewal dates that have expired or fall within the next 60 days. Overdue items are flagged with a destructive badge and day count; upcoming items show their renewal date and relative days.

## Download PDF

**Download PDF** generates the portfolio PDF report through the existing `/api/dashboard/report` endpoint. It includes overview stats (vendor count, average score, open findings, and needs attention), score distribution, vendors by tier, assessment status counts, the full vendor table sorted lowest score first, and top deficient controls for board presentations or periodic review meetings.
