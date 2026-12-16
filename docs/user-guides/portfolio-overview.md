# Portfolio overview

The **Portfolio overview** screen (`/reports/portfolio`) is the analytical and reporting companion to the dashboard. It collects the portfolio-wide views that answer how the vendor portfolio is doing and what systemic gaps need attention.

Access requires **Vendors: view**, the same as the dashboard. Sections that depend on assessments and findings are hidden unless the role also has **Assessments: view**. The **Download PDF** action and `/api/dashboard/report` retain the existing **Vendors: view** permission, so the PDF includes portfolio-level assessment and finding aggregates for any user with that permission even when those sections are hidden on the page.

## Summary strip

Four compact cards at the top of the page mirror the PDF report snapshot: vendor count, average score, open findings (with the critical count), and needs attention (with the overdue count).

## Needs attention and certificates

The first row pairs **Needs attention** with **Certificates & contracts** on wide screens:

- Summary pills for unreviewed submissions, clarifications awaiting vendors, and — for users who can manage settings — failed emails in the last 24 hours.
- Expandable groups for overdue assessments, vendors below the amber score threshold, and reassessments due or overdue (including those in the next 60 days).
- **Certificates & contracts** lists expired or upcoming vendor certifications and contract renewal dates within the next 60 days. Overdue items are flagged with a destructive badge and day count; upcoming items show their renewal date and relative days.

## Portfolio analytics

Breakdown cards use the same label/count progress-bar styling as the dashboard **Open findings** card. Each clickable row drills into the relevant filtered list:

- **Portfolio health** — stacked RAG distribution bar with labelled rows showing vendor count and percentage for green, amber, red, and unscored. The threshold subtitle reflects the configured values from Admin → Scoring.
- **Risk by tier** — stacked RAG bar for each vendor tier with its total count; filterable tiers link to the vendors list by tier.
- **Coverage** — assessed in the last 12 months, not assessed in the last 12 months, never assessed, and mapped to a framework, with counts out of total vendors.
- **Open findings by severity** — open findings grouped into critical, high, medium, and low; each row links to the filtered risk register.
- **Assessment status** — assessment counts by lifecycle status. Each row links to the filtered assessments list; overdue assessments appear as a separate callout linking to the overdue scope rather than as an additional status bar.

## Highest-risk vendors and top deficient controls

- **Highest-risk vendors** — the six lowest-scoring vendors, with unassessed vendors listed last. Each row shows the latest assessment, score badge, and either an overdue badge (when the vendor has overdue assessments) or the vendor tier badge.
- **Top deficient controls** — the controls most frequently marked non-compliant across vendor assessments, with a link to the risk register. An explicit empty state appears when there are no mapped non-compliant controls.

## Download PDF

**Download PDF** generates the portfolio PDF report through the existing `/api/dashboard/report` endpoint. It includes overview stats (vendor count, average score, open findings, and needs attention), score distribution, vendors by tier, assessment status counts, the full vendor table sorted lowest score first, and top deficient controls for board presentations or periodic review meetings.
