# Portfolio overview

The **Portfolio overview** screen (`/reports/portfolio`) is the analytical and reporting companion to the dashboard. It collects the portfolio-wide views that answer how the vendor portfolio is doing and what systemic gaps need attention.

Access requires **Vendors: view**, the same as the dashboard. Roles without **Assessments: view** see a warning callout explaining that portfolio scores, findings, coverage, and needs-attention analytics are hidden, and can still view certificates and contracts. Loading skeletons and a retryable error boundary cover the page. Sections that depend on assessments and findings are hidden unless the role also has **Assessments: view**.

## Summary strip

Four compact cards at the top of the page mirror the PDF report snapshot: vendor count, average score (mean of each vendor's latest scored assessment — the same definition as the Dashboard, with a definition note), open findings (with the critical count), and **Open attention items** (the total across active areas shown in the Needs attention card, with an area count note). The open findings card and its rows use the same shared severity component and links as the Dashboard.

## Needs attention and certificates

The first row pairs **Needs attention** with **Certificates & contracts** on wide screens:

- A compact **Area / What / Count** triage table covering unreviewed submissions, overdue assessments, vendors below the amber score threshold, reassessments with a stored next-review date due or overdue (including those in the next 60 days), clarifications awaiting vendors, and — for users who can manage settings — failed emails in the last 24 hours.
- Every row opens a slide-over Sheet listing the underlying assessments, vendors, or failed emails, with a footer link to the relevant filtered list or ordering. This keeps the page layout stable while drilling into details.
- The card header and the summary KPI use the same calculation: total open items across the active areas (unreviewed submissions, overdue assessments, below-threshold vendors, reassessments with a stored next-review date due/overdue in the next 60 days, clarifications awaiting vendors, and — for users who can manage settings — failed emails in the last 24 hours).
- **Certificates & contracts** shows the first three expired or upcoming vendor certifications and contract renewal dates within the next 60 days. When there are more than three, **View all** opens the full list in a slide-over Sheet. Overdue items are flagged with a destructive badge and day count; upcoming items show their renewal date and relative days.

## Portfolio analytics

Breakdown cards use the same label/count progress-bar styling as the dashboard **Open findings** card. Each clickable row drills into the relevant filtered list:

- **Portfolio health** — stacked RAG distribution bar with labelled rows showing vendor count and percentage for green, amber, red, and unscored. The threshold subtitle reflects the configured values from Admin → Scoring.
- **Risk by tier** — stacked RAG bar for each vendor tier with its total count; filterable tiers link to the vendors list by tier.
- **Coverage** — mutually exclusive freshness buckets (assessed in the last 12 months, stale older than 12 months, never assessed) with counts out of total vendors and progress bars, then a separate secondary framework-mapping count and note explaining that mapping overlaps freshness. Dashboard and Portfolio use the same shared coverage card.
- **Open findings by severity** — open findings grouped into critical, high, medium, and low; each row links to the filtered risk register.
- **Assessment status** — assessment counts by lifecycle status. Each row links to the filtered assessments list; overdue assessments appear as a separate callout linking to the overdue scope rather than as an additional status bar.

## Highest-risk vendors and top deficient controls

- **Highest-risk vendors** — the six lowest-scoring vendors, with unassessed vendors listed last. Each row shows the latest assessment, score badge, and either an overdue badge (when the vendor has overdue assessments) or the vendor tier badge.
- **Top deficient controls** — the controls most frequently marked non-compliant across vendor assessments, with a link to the risk register. An explicit empty state appears when there are no mapped non-compliant controls.

## Download PDF

**Obligations PDF** downloads the certificates, contracts, and reassessments schedule through `/api/reports/obligations` (see [PDF reports](./reports)).

**Download PDF** generates the portfolio PDF report through the existing `/api/dashboard/report` endpoint. For callers with **Assessments: view**, it includes overview stats (vendor count, average score, open findings with critical count, and needs attention with overdue count), score distribution with configured RAG thresholds, open findings by severity, coverage, risk by tier, assessment status counts, needs-attention detail (the six-category breakdown: unreviewed submissions, overdue assessments, below-threshold vendors, reassessments with a stored next-review date due or overdue, clarifications awaiting vendors, and failed emails where the caller has Settings: manage), the full vendor table sorted lowest score first with last assessed date, open findings and overdue counts, top deficient controls with framework and domain, certificates and contracts due or overdue in the next 60 days, and methodology notes for board presentations, periodic review meetings, or external audit evidence. Without **Assessments: view**, the PDF is limited to the vendor register, certificates and contracts, and methodology notes.
